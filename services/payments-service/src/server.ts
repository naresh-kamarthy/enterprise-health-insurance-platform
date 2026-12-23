import { createServer } from 'node:http'
import {
  createEventPublisher,
  startOutboxRelay,
  type EventLogger,
  type OutboxRelay,
} from '@ehim/eventing'
import { app } from './app.ts'
import {
  PaymentEventModel,
  initPaymentRepository,
} from './modules/payments/index.ts'
import { disconnectMongo } from './infrastructure/mongo.ts'
import { logger } from './platform/logger.ts'
import { env } from './config/env.ts'
import { initTelemetry, shutdownTelemetry } from '@ehim/observability'

try {
  await initPaymentRepository()
} catch (error) {
  logger.error({ err: error }, 'Repository initialization failed')
  process.exit(1)
}

const eventLogger: EventLogger = (obj, msg) => logger.info(obj, msg)

const eventPublisher = createEventPublisher({
  brokers: env.KAFKA_BROKERS,
  clientId: 'payments-service',
  logger: eventLogger,
})

const relays: OutboxRelay[] = [
  startOutboxRelay({
    model: PaymentEventModel,
    publisher: eventPublisher,
    intervalMs: env.EVENT_RELAY_INTERVAL_MS,
    logger: eventLogger,
  }),
]

await initTelemetry('payments-service', env.OTEL_EXPORTER_OTLP_ENDPOINT)

const httpServer = createServer(app)

const server = httpServer.listen(env.PORT, () => {
  logger.info({ port: env.PORT }, 'Payments service listening')
})

function shutdown(signal: NodeJS.Signals) {
  logger.info({ signal }, 'Payments service shutdown requested')
  for (const relay of relays) relay.stop()
  server.close(async (error) => {
    if (error) {
      logger.error({ err: error }, 'Payments service shutdown failed')
      process.exitCode = 1
      return
    }

    try {
      await eventPublisher.close()
      await disconnectMongo()
    } catch (disconnectError) {
      logger.error({ err: disconnectError }, 'Shutdown cleanup failed')
    }

    await shutdownTelemetry()

    logger.info('Payments service stopped')
  })
}

process.once('SIGINT', () => shutdown('SIGINT'))
process.once('SIGTERM', () => shutdown('SIGTERM'))
