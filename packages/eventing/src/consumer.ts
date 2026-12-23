import { Kafka } from 'kafkajs'
import type { PlatformEventEnvelope } from '@ehim/contracts'
import { parseEventEnvelope } from './envelope.ts'
import type { EventLogger, EventPublisher } from './publisher.ts'

export interface ConsumedMessage {
  topic: string
  value: string | Buffer
  key?: string | null
}

export type EventMessageHandler = (
  envelope: PlatformEventEnvelope,
) => Promise<void>

export interface ProcessedEventStore {
  /**
   * Atomically claims an eventId for processing. Returns false when the
   * event was already claimed — callers treat that as a duplicate delivery.
   */
  claim(eventId: string): Promise<boolean>
  /** Releases a claim after dead-lettering so a manual replay can reprocess. */
  release(eventId: string): Promise<void>
}

export interface DeadLetterPublisher {
  publishDeadLetter(
    topic: string,
    message: ConsumedMessage,
    reason: 'INVALID_EVENT' | 'HANDLER_FAILED',
    error?: unknown,
  ): Promise<void>
}

export type ConsumeOutcome = 'processed' | 'duplicate' | 'dead-lettered'

const noopLog: EventLogger = () => {}

function errorMessage(error: unknown) {
  if (error instanceof Error) return error.message
  return String(error)
}

export function createDeadLetterPublisher(
  publisher: EventPublisher,
): DeadLetterPublisher {
  return {
    async publishDeadLetter(topic, message, reason, error) {
      const payload = {
        deadLetteredAt: new Date().toISOString(),
        originalTopic: topic,
        dlqTopic: `${topic}.dlq`,
        reason,
        error: error === undefined ? null : errorMessage(error),
        key: message.key ?? null,
        value:
          typeof message.value === 'string'
            ? message.value
            : message.value.toString('utf8'),
      }
      await publisher.publish(`${topic}.dlq`, message.key ?? null, JSON.stringify(payload))
    },
  }
}

export async function processConsumedMessage(
  message: ConsumedMessage,
  deps: {
    store: ProcessedEventStore
    handler: EventMessageHandler
    dlq: DeadLetterPublisher
    maxAttempts?: number
    baseDelayMs?: number
    sleep?: (ms: number) => Promise<void>
    logger?: EventLogger
  },
): Promise<ConsumeOutcome> {
  const log = deps.logger ?? noopLog
  const maxAttempts = deps.maxAttempts ?? 3
  const baseDelayMs = deps.baseDelayMs ?? 200
  const sleep =
    deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))

  let envelope: PlatformEventEnvelope
  try {
    envelope = parseEventEnvelope(message.value)
  } catch (error) {
    log(
      { topic: message.topic, err: errorMessage(error) },
      'consumed message failed event validation',
    )
    await deps.dlq.publishDeadLetter(message.topic, message, 'INVALID_EVENT', error)
    return 'dead-lettered'
  }

  const claimed = await deps.store.claim(envelope.eventId)
  if (!claimed) return 'duplicate'

  let lastError: unknown
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await deps.handler(envelope)
      return 'processed'
    } catch (error) {
      lastError = error
      log(
        {
          topic: message.topic,
          eventId: envelope.eventId,
          type: envelope.type,
          attempt,
          err: errorMessage(error),
        },
        'event handler attempt failed',
      )
      if (attempt < maxAttempts) {
        await sleep(baseDelayMs * 2 ** (attempt - 1))
      }
    }
  }

  // If the DLQ publish fails, the claim stays in place and the error
  // propagates: the offset stays uncommitted and the broker redelivers.
  await deps.dlq.publishDeadLetter(
    message.topic,
    message,
    'HANDLER_FAILED',
    lastError,
  )
  await deps.store.release(envelope.eventId)
  return 'dead-lettered'
}

export interface KafkaConsumerHandle {
  disconnect(): Promise<void>
}

export async function startKafkaConsumer(options: {
  brokers: string[]
  groupId: string
  topics: string[]
  clientId?: string
  process: (message: ConsumedMessage) => Promise<ConsumeOutcome>
  logger?: EventLogger
}): Promise<KafkaConsumerHandle> {
  const kafka = new Kafka({
    clientId: options.clientId ?? options.groupId,
    brokers: options.brokers,
  })
  const consumer = kafka.consumer({ groupId: options.groupId })
  await consumer.connect()
  await consumer.subscribe({ topics: options.topics })
  await consumer.run({
    eachMessage: async ({ topic, message }) => {
      await options.process({
        topic,
        value: message.value ?? Buffer.alloc(0),
        key: message.key ? message.key.toString('utf8') : null,
      })
    },
  })
  return {
    async disconnect() {
      await consumer.disconnect()
    },
  }
}
