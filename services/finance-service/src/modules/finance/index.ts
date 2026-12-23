export { initFinanceRepository } from './finance.container.ts'
export { financeRouter } from './finance.routes.ts'

import {
  createDeadLetterPublisher,
  createEventPublisher,
  processConsumedMessage,
  startKafkaConsumer,
  type EventMessageHandler,
  type KafkaConsumerHandle,
  type ProcessedEventStore,
} from '@ehim/eventing'
import { platformEventEnvelopeSchema, platformEventTopics as topics } from '@ehim/contracts'
import { env } from '../../config/env.ts'
import { logger } from '../../platform/logger.ts'
import { applyPlatformEvent } from './finance.consumer.ts'
import { financeRepository } from './finance.container.ts'

const ALL_EVENT_TOPICS = Object.values(topics)

function buildFinanceEventMessageHandler(): EventMessageHandler {
  return async (envelope) => {
    platformEventEnvelopeSchema.parse(envelope)
    await applyPlatformEvent(financeRepository, envelope)
  }
}

interface FinanceConsumerRuntime {
  disconnect(): Promise<void>
}

export async function startFinanceConsumer(): Promise<FinanceConsumerRuntime | undefined> {
  const brokers = env.KAFKA_BROKERS
    ?.split(',')
    .map((broker) => broker.trim())
    .filter((broker) => broker.length > 0)
  if (!brokers || brokers.length === 0) {
    logger.info('KAFKA_BROKERS not configured — finance event consumer disabled')
    return undefined
  }

  const log = (obj: Record<string, unknown>, msg: string) => logger.info(obj, msg)
  const clientId = 'finance-service'
  const publisher = createEventPublisher({
    brokers: env.KAFKA_BROKERS,
    clientId,
    logger: log,
  })
  const dlq = createDeadLetterPublisher(publisher)
  const store: ProcessedEventStore = {
    claim: (eventId) => financeRepository.claimProcessedEvent(eventId),
    release: (eventId) => financeRepository.releaseProcessedEvent(eventId),
  }
  const handler = buildFinanceEventMessageHandler()

  const consumer: KafkaConsumerHandle = await startKafkaConsumer({
    brokers,
    groupId: `${clientId}-events`,
    topics: ALL_EVENT_TOPICS,
    clientId,
    process: (message) =>
      processConsumedMessage(message, { store, handler, dlq, logger: log }),
    logger: log,
  })

  logger.info({ topics: ALL_EVENT_TOPICS }, 'Finance event consumer started')

  return {
    async disconnect() {
      await consumer.disconnect()
      await publisher.close()
    },
  }
}
