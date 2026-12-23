import {
  createEventPublisher,
  startOutboxRelay,
  type EventLogger,
} from '@ehim/eventing'
import { app } from './app.ts'
import { initCoverageRepository } from './modules/coverage/index.ts'
import { CoverageEventModel } from './modules/coverage/infrastructure/mongoModels.ts'
import { decryptingCoverageOutboxModel } from './modules/coverage/coverage.outbox.ts'
import { disconnectMongo } from './infrastructure/mongo.ts'
import { logger } from './platform/logger.ts'
import { env } from './config/env.ts'
import { initTelemetry, shutdownTelemetry } from '@ehim/observability'
import { scheduleRenewalNotices } from './modules/coverage/coverage.service.ts'

try {
  await initCoverageRepository()
} catch (error) {
  logger.error({ err: error }, 'Repository initialization failed')
  process.exit(1)
}

const eventLogger: EventLogger = (obj, msg) => logger.info(obj, msg)
const eventPublisher = createEventPublisher({
  brokers: env.KAFKA_BROKERS,
  clientId: 'coverage-service',
  logger: eventLogger,
})
const outboxRelay = startOutboxRelay({
  model: decryptingCoverageOutboxModel(CoverageEventModel),
  publisher: eventPublisher,
  intervalMs: env.EVENT_RELAY_INTERVAL_MS,
  logger: eventLogger,
})

await initTelemetry('coverage-service', env.OTEL_EXPORTER_OTLP_ENDPOINT)

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT }, 'Coverage service listening')
})

async function runRenewalNoticeSweep() {
  try {
    const created = await scheduleRenewalNotices()
    if (created > 0) logger.info({ created }, 'Renewal notices created')
  } catch (error) {
    logger.error({ err: error }, 'Renewal notice sweep failed')
  }
}

void runRenewalNoticeSweep()
const renewalNoticeTimer = setInterval(() => {
  void runRenewalNoticeSweep()
}, env.RENEWAL_NOTICE_INTERVAL_MS)
renewalNoticeTimer.unref()

function shutdown(signal: NodeJS.Signals) {
  logger.info({ signal }, 'Coverage service shutdown requested')
  clearInterval(renewalNoticeTimer)
  outboxRelay.stop()
  server.close(async (error) => {
    if (error) {
      logger.error({ err: error }, 'Coverage service shutdown failed')
      process.exitCode = 1
      return
    }

    try {
      await eventPublisher.close()
      await disconnectMongo()
    } catch (disconnectError) {
      logger.error({ err: disconnectError }, 'MongoDB disconnect failed during shutdown')
    }

    await shutdownTelemetry()

    logger.info('Coverage service stopped')
  })
}

process.once('SIGINT', () => shutdown('SIGINT'))
process.once('SIGTERM', () => shutdown('SIGTERM'))
