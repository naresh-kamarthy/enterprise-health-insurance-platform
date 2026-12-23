import {
  createDeadLetterPublisher,
  createEventPublisher,
  processConsumedMessage,
  startKafkaConsumer,
  type EventMessageHandler,
  type KafkaConsumerHandle,
  type ProcessedEventStore,
} from '@ehim/eventing'
import { platformEventTopics as topics } from '@ehim/contracts'
import { env } from '../../config/env.ts'
import { logger } from '../../platform/logger.ts'
import { MongoEventInboxRepository } from './eventInbox.mongoRepository.ts'
import { publishMemberEvent } from './eventInbox.realtime.ts'
import type { EventInboxRepository } from './eventInbox.repository.ts'
import type { MemberEventListFilter, MemberEventRecord } from './eventInbox.types.ts'

class UninitializedEventInboxRepository implements EventInboxRepository {
  private fail(): never {
    throw new Error('Event inbox repository has not been initialized')
  }

  insertEvent(_record: MemberEventRecord): Promise<boolean> {
    return this.fail()
  }

  listEvents(_filter: MemberEventListFilter): Promise<MemberEventRecord[]> {
    return this.fail()
  }

  claimProcessedEvent(_eventId: string): Promise<boolean> {
    return this.fail()
  }

  releaseProcessedEvent(_eventId: string): Promise<void> {
    return this.fail()
  }
}

class DelegatingEventInboxRepository implements EventInboxRepository {
  private delegate: EventInboxRepository = new UninitializedEventInboxRepository()

  setDelegate(repository: EventInboxRepository) {
    this.delegate = repository
  }

  insertEvent(record: MemberEventRecord) {
    return this.delegate.insertEvent(record)
  }

  listEvents(filter: MemberEventListFilter) {
    return this.delegate.listEvents(filter)
  }

  claimProcessedEvent(eventId: string) {
    return this.delegate.claimProcessedEvent(eventId)
  }

  releaseProcessedEvent(eventId: string) {
    return this.delegate.releaseProcessedEvent(eventId)
  }
}

export const eventInboxRepository = new DelegatingEventInboxRepository()

export function initEventInboxRepository() {
  eventInboxRepository.setDelegate(new MongoEventInboxRepository())
}

const ALL_EVENT_TOPICS = Object.values(topics)

export function buildEventMessageHandler(): EventMessageHandler {
  return async (envelope) => {
    if (!envelope.memberId) return
    const record = {
      id: envelope.eventId,
      type: envelope.type,
      aggregateId: envelope.aggregateId,
      memberId: envelope.memberId,
      coverageId: envelope.coverageId ?? null,
      occurredAt: new Date(envelope.occurredAt),
      receivedAt: new Date(),
    }
    const inserted = await eventInboxRepository.insertEvent(record)
    if (inserted) publishMemberEvent(record)
  }
}

export interface EventConsumerRuntime {
  disconnect(): Promise<void>
}

export async function startEventConsumer(): Promise<EventConsumerRuntime | undefined> {
  const brokers = env.KAFKA_BROKERS
    ?.split(',')
    .map((broker) => broker.trim())
    .filter((broker) => broker.length > 0)
  if (!brokers || brokers.length === 0) {
    logger.info('KAFKA_BROKERS not configured — event consumer disabled')
    return undefined
  }

  const log = (obj: Record<string, unknown>, msg: string) => logger.info(obj, msg)
  const clientId = 'member-service'
  const publisher = createEventPublisher({
    brokers: env.KAFKA_BROKERS,
    clientId,
    logger: log,
  })
  const dlq = createDeadLetterPublisher(publisher)
  const store: ProcessedEventStore = {
    claim: (eventId) => eventInboxRepository.claimProcessedEvent(eventId),
    release: (eventId) => eventInboxRepository.releaseProcessedEvent(eventId),
  }
  const handler = buildEventMessageHandler()

  const consumer: KafkaConsumerHandle = await startKafkaConsumer({
    brokers,
    groupId: `${clientId}-events`,
    topics: ALL_EVENT_TOPICS,
    clientId,
    process: (message) =>
      processConsumedMessage(message, { store, handler, dlq, logger: log }),
    logger: log,
  })

  logger.info({ topics: ALL_EVENT_TOPICS }, 'Event consumer started')

  return {
    async disconnect() {
      await consumer.disconnect()
      await publisher.close()
    },
  }
}
