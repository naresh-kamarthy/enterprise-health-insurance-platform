import { app } from './app.ts'
import { initAuthRepository } from './modules/auth/index.ts'
import { disconnectMongo } from './infrastructure/mongo.ts'
import { closeRedis, getRedis } from './platform/redis.ts'
import { logger } from './platform/logger.ts'
import { env } from './config/env.ts'
import { initTelemetry, shutdownTelemetry } from '@ehim/observability'

try {
  await initAuthRepository()
} catch (error) {
  logger.error({ err: error }, 'Repository initialization failed')
  process.exit(1)
}

await getRedis()

await initTelemetry('identity-service', env.OTEL_EXPORTER_OTLP_ENDPOINT)

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT }, 'Identity service listening')
})

function shutdown(signal: NodeJS.Signals) {
  logger.info({ signal }, 'Identity service shutdown requested')
  server.close(async (error) => {
    if (error) {
      logger.error({ err: error }, 'Identity service shutdown failed')
      process.exitCode = 1
      return
    }

    try {
      await disconnectMongo()
    } catch (disconnectError) {
      logger.error({ err: disconnectError }, 'MongoDB disconnect failed during shutdown')
    }

    await closeRedis()

    await shutdownTelemetry()

    logger.info('Identity service stopped')
  })
}

process.once('SIGINT', () => shutdown('SIGINT'))
process.once('SIGTERM', () => shutdown('SIGTERM'))
