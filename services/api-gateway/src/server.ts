import { createServer as createHttpServer } from 'node:http'
import { createServer as createHttpsServer } from 'node:https'
import { readFileSync } from 'node:fs'
import { app } from './app.ts'
import { logger } from './platform/logger.ts'
import { env } from './config/env.ts'
import { initTelemetry, shutdownTelemetry } from '@ehim/observability'


await initTelemetry('api-gateway', env.OTEL_EXPORTER_OTLP_ENDPOINT)

// TLS is opt-in: set both TLS_CERT_PATH and TLS_KEY_PATH to terminate HTTPS at
// the edge. Otherwise the gateway serves plain HTTP and expects TLS to be
// terminated upstream (ingress/LB).
const tlsConfigured = Boolean(env.TLS_CERT_PATH && env.TLS_KEY_PATH)
if (Boolean(env.TLS_CERT_PATH) !== Boolean(env.TLS_KEY_PATH)) {
  throw new Error('TLS_CERT_PATH and TLS_KEY_PATH must be set together')
}

const server = tlsConfigured
  ? createHttpsServer(
      {
        cert: readFileSync(env.TLS_CERT_PATH as string),
        key: readFileSync(env.TLS_KEY_PATH as string),
      },
      app,
    )
  : createHttpServer(app)

server.listen(env.PORT, () => {
  logger.info({ port: env.PORT, tls: tlsConfigured }, 'API gateway listening')
})

/**
 * Gracefully shutdown the API gateway server on SIGINT or SIGTERM signals.
 * @param signal - The signal that triggered the shutdown.
 */
function shutdown(signal: NodeJS.Signals) {
  logger.info({ signal }, 'API gateway shutdown requested')
  server.close(async (error) => {
    if (error) {
      logger.error({ err: error }, 'API gateway shutdown failed')
      process.exitCode = 1
      return
    }

    await shutdownTelemetry()
    logger.info('API gateway stopped')
  })
}

process.once('SIGINT', () => shutdown('SIGINT'))
process.once('SIGTERM', () => shutdown('SIGTERM'))
