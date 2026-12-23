import { createServer } from 'node:http'
import { app } from './app.ts'
import { initMembersRepository } from './modules/members/index.ts'
import {
  attachEventInboxRealtime,
  closeEventInboxRealtime,
  initEventInboxRepository,
  startEventConsumer,
  type EventConsumerRuntime,
} from './modules/eventInbox/index.ts'
import { disconnectMongo } from './infrastructure/mongo.ts'
import { logger } from './platform/logger.ts'
import { env } from './config/env.ts'
import { initTelemetry, shutdownTelemetry } from '@ehim/observability'

try {
  await initMembersRepository()
  initEventInboxRepository()
} catch (error) {
  logger.error({ err: error }, 'Repository initialization failed')
  process.exit(1)
}

let eventConsumer: EventConsumerRuntime | undefined
try {
  eventConsumer = await startEventConsumer()
} catch (error) {
  logger.error({ err: error }, 'Event consumer initialization failed')
}

await initTelemetry('member-service', env.OTEL_EXPORTER_OTLP_ENDPOINT)

const httpServer = createServer(app)
attachEventInboxRealtime(httpServer)

const server = httpServer.listen(env.PORT, () => {
  logger.info({ port: env.PORT }, 'Member service listening')
})

function shutdown(signal: NodeJS.Signals) {
  logger.info({ signal }, 'Member service shutdown requested')
  server.close(async (error) => {
    if (error) {
      logger.error({ err: error }, 'Member service shutdown failed')
      process.exitCode = 1
      return
    }

    try {
      await eventConsumer?.disconnect()
      await closeEventInboxRealtime()
      await disconnectMongo()
    } catch (disconnectError) {
      logger.error({ err: disconnectError }, 'Shutdown cleanup failed')
    }

    await shutdownTelemetry()

    logger.info('Member service stopped')
  })
}

process.once('SIGINT', () => shutdown('SIGINT'))
process.once('SIGTERM', () => shutdown('SIGTERM'))
