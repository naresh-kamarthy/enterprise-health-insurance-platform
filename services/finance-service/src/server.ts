import { app } from './app.ts'
import { initFinanceRepository, startFinanceConsumer } from './modules/finance/index.ts'
import { disconnectMongo } from './infrastructure/mongo.ts'
import { logger } from './platform/logger.ts'
import { env } from './config/env.ts'
import { initTelemetry, shutdownTelemetry } from '@ehim/observability'

try {
  await initFinanceRepository()
} catch (error) {
  logger.error({ err: error }, 'Repository initialization failed')
  process.exit(1)
}

const consumer = await startFinanceConsumer()

await initTelemetry('finance-service', env.OTEL_EXPORTER_OTLP_ENDPOINT)

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT }, 'Finance service listening')
})

function shutdown(signal: NodeJS.Signals) {
  logger.info({ signal }, 'Finance service shutdown requested')
  server.close(async (error) => {
    if (error) {
      logger.error({ err: error }, 'Finance service shutdown failed')
      process.exitCode = 1
      return
    }

    try {
      await consumer?.disconnect()
      await disconnectMongo()
    } catch (disconnectError) {
      logger.error({ err: disconnectError }, 'Shutdown cleanup failed')
    }

    await shutdownTelemetry()

    logger.info('Finance service stopped')
  })
}

process.once('SIGINT', () => shutdown('SIGINT'))
process.once('SIGTERM', () => shutdown('SIGTERM'))
