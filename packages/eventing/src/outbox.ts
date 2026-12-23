import type { EventLogger, EventPublisher } from './publisher.ts'
import { envelopeFromOutbox, topicForEnvelope, type OutboxRecord } from './envelope.ts'

export interface OutboxQueryModel {
  find(filter: Record<string, unknown>): {
    sort(sort: Record<string, 1 | -1>): {
      limit(count: number): { lean(): Promise<OutboxRecord[]> }
    }
  }
  findByIdAndUpdate(id: string, update: Record<string, unknown>): Promise<unknown>
}

export interface OutboxBatchResult {
  scanned: number
  published: number
  failed: number
  deadLettered: number
}

const noopLog: EventLogger = () => {}
const MAX_PUBLISH_ATTEMPTS = 25

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

export async function publishOutboxBatch(options: {
  model: OutboxQueryModel
  publisher: EventPublisher
  batchSize?: number
  logger?: EventLogger
}): Promise<OutboxBatchResult> {
  const { model, publisher } = options
  const batchSize = options.batchSize ?? 100
  const log = options.logger ?? noopLog

  const documents = await model
    .find({
      deadLettered: { $ne: true },
      $or: [{ publishedAt: { $exists: false } }, { publishedAt: null }],
    })
    .sort({ occurredAt: 1 })
    .limit(batchSize)
    .lean()

  let published = 0
  let failed = 0
  let deadLettered = 0

  for (const document of documents) {
    let envelope
    try {
      envelope = envelopeFromOutbox(document)
    } catch (error) {
      // Contract-invalid outbox rows can never publish; quarantine them so
      // they do not block the ordered queue.
      deadLettered += 1
      const message = errorMessage(error)
      log(
        { eventId: document._id, type: document.type, err: message },
        'outbox event failed schema validation',
      )
      await model
        .findByIdAndUpdate(document._id, {
          $set: { deadLettered: true, lastPublishError: message },
        })
        .catch(() => {})
      continue
    }

    try {
      await publisher.publish(
        topicForEnvelope(envelope),
        envelope.aggregateId ?? envelope.eventId,
        JSON.stringify(envelope),
      )
      await model.findByIdAndUpdate(document._id, {
        $set: { publishedAt: new Date() },
        $unset: { lastPublishError: '' },
      })
      published += 1
    } catch (error) {
      failed += 1
      const message = errorMessage(error)
      const attempts = (document.publishAttempts ?? 0) + 1
      log(
        { eventId: document._id, type: document.type, attempts, err: message },
        'outbox publish failed',
      )
      await model
        .findByIdAndUpdate(document._id, {
          $inc: { publishAttempts: 1 },
          $set: {
            lastPublishError: message,
            ...(attempts >= MAX_PUBLISH_ATTEMPTS ? { deadLettered: true } : {}),
          },
        })
        .catch(() => {})
      if (attempts >= MAX_PUBLISH_ATTEMPTS) deadLettered += 1
      break
    }
  }

  return { scanned: documents.length, published, failed, deadLettered }
}

export interface OutboxRelay {
  tick(): Promise<OutboxBatchResult>
  stop(): void
}

export function startOutboxRelay(options: {
  model: OutboxQueryModel
  publisher: EventPublisher
  intervalMs?: number
  batchSize?: number
  logger?: EventLogger
}): OutboxRelay {
  const intervalMs = options.intervalMs ?? 5000
  const log = options.logger ?? noopLog
  let stopped = false

  async function tick(): Promise<OutboxBatchResult> {
    try {
      return await publishOutboxBatch(options)
    } catch (error) {
      log({ err: errorMessage(error) }, 'outbox relay tick failed')
      return { scanned: 0, published: 0, failed: 0, deadLettered: 0 }
    }
  }

  const timer = setInterval(() => {
    if (!stopped) void tick()
  }, intervalMs)
  timer.unref()

  void tick()

  return {
    tick,
    stop() {
      stopped = true
      clearInterval(timer)
    },
  }
}
