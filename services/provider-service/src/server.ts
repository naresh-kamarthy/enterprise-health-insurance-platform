import { app } from './app.ts'
import { initProvidersRepository } from './modules/providers/index.ts'
import { disconnectMongo } from './infrastructure/mongo.ts'
import { logger } from './platform/logger.ts'
import { env } from './config/env.ts'
import { initTelemetry, shutdownTelemetry } from '@ehim/observability'

try {
  await initProvidersRepository()
} catch (error) {
  logger.error({ err: error }, 'Repository initialization failed')
  process.exit(1)
}

await initTelemetry('provider-service', env.OTEL_EXPORTER_OTLP_ENDPOINT)

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT }, 'Provider service listening')
})

function shutdown(signal: NodeJS.Signals) {
  logger.info({ signal }, 'Provider service shutdown requested')
  server.close(async (error) => {
    if (error) {
      logger.error({ err: error }, 'Provider service shutdown failed')
      process.exitCode = 1
      return
    }

    try {
      await disconnectMongo()
    } catch (disconnectError) {
      logger.error({ err: disconnectError }, 'MongoDB disconnect failed during shutdown')
    }

    await shutdownTelemetry()

    logger.info('Provider service stopped')
  })
}

process.once('SIGINT', () => shutdown('SIGINT'))
process.once('SIGTERM', () => shutdown('SIGTERM'))
