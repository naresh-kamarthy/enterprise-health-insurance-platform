import { createServer } from 'node:http'
import {
  createEventPublisher,
  startOutboxRelay,
  type EventLogger,
  type OutboxRelay,
} from '@ehim/eventing'
import { app } from './app.ts'
import {
  attachIntakeRealtime,
  closeIntakeRealtime,
  initIntakeRepository,
  loadAuthorizedIntakeRecord,
} from './modules/intake/index.ts'
import { initDocumentRepository } from './modules/documents/index.ts'
import {
  initInvestigationRepository,
  InvestigationEventModel,
} from './modules/investigations/index.ts'
import { initWorkflowRepository } from './modules/workflows/index.ts'
import { IntakeEventModel } from './modules/intake/infrastructure/mongoModels.ts'
import { DocumentEventModel } from './modules/documents/infrastructure/mongoModels.ts'
import { disconnectMongo } from './infrastructure/mongo.ts'
import { logger } from './platform/logger.ts'
import { env } from './config/env.ts'
import { initTelemetry, shutdownTelemetry } from '@ehim/observability'

try {
  await initIntakeRepository()
  await initDocumentRepository()
  await initInvestigationRepository()
  await initWorkflowRepository()
} catch (error) {
  logger.error({ err: error }, 'Repository initialization failed')
  process.exit(1)
}

// Create an event logger that logs events using the Pino logger instance
const eventLogger: EventLogger = (obj, msg) => logger.info(obj, msg)

/**
 * Create an event publisher that connects to the Kafka brokers specified in the environment variables.
 * The publisher will use the event logger to log events and will identify itself as the 'claims-service'.
 */
const eventPublisher = createEventPublisher({
  brokers: env.KAFKA_BROKERS,
  clientId: 'claims-service',
  logger: eventLogger,
})

// Start outbox relays for IntakeEventModel and DocumentEventModel to handle event publishing at specified intervals.
const relays: OutboxRelay[] = [
  startOutboxRelay({
    model: IntakeEventModel,
    publisher: eventPublisher,
    intervalMs: env.EVENT_RELAY_INTERVAL_MS,
    logger: eventLogger,
  }),
  startOutboxRelay({
    model: DocumentEventModel,
    publisher: eventPublisher,
    intervalMs: env.EVENT_RELAY_INTERVAL_MS,
    logger: eventLogger,
  }),
  startOutboxRelay({
    model: InvestigationEventModel,
    publisher: eventPublisher,
    intervalMs: env.EVENT_RELAY_INTERVAL_MS,
    logger: eventLogger,
  }),
]

await initTelemetry('claims-service', env.OTEL_EXPORTER_OTLP_ENDPOINT)

const httpServer = createServer(app)
attachIntakeRealtime(httpServer, { loadAuthorized: loadAuthorizedIntakeRecord })

const server = httpServer.listen(env.PORT, () => {
  logger.info({ port: env.PORT }, 'Claims service listening')
})

/**
 * Gracefully shuts down the claims service by stopping the outbox relays, closing the HTTP server,
 * and disconnecting from the MongoDB database. Logs any errors encountered during shutdown.
 * @param signal - The signal that triggered the shutdown (e.g., SIGINT, SIGTERM).
 */
function shutdown(signal: NodeJS.Signals) {
  logger.info({ signal }, 'Claims service shutdown requested')
  for (const relay of relays) relay.stop()
  server.close(async (error) => {
    if (error) {
      logger.error({ err: error }, 'Claims service shutdown failed')
      process.exitCode = 1
      return
    }

    try {
      await closeIntakeRealtime()
      await eventPublisher.close()
      await disconnectMongo()
    } catch (disconnectError) {
      logger.error({ err: disconnectError }, 'Shutdown cleanup failed')
    }

    await shutdownTelemetry()

    logger.info('Claims service stopped')
  })
}

process.once('SIGINT', () => shutdown('SIGINT'))
process.once('SIGTERM', () => shutdown('SIGTERM'))
