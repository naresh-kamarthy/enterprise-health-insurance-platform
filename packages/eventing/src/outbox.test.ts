import { describe, expect, it } from 'vitest'
import { publishOutboxBatch, type OutboxQueryModel } from './outbox.ts'
import type { OutboxRecord } from './envelope.ts'
import type { EventPublisher } from './publisher.ts'

type StoredDoc = OutboxRecord & Record<string, unknown>

function createFakeModel(initial: StoredDoc[]) {
  const docs = [...initial]
  const model: OutboxQueryModel = {
    find(filter: Record<string, unknown>) {
      const filtered = docs.filter((doc) => {
        const deadLetteredFilter = filter.deadLettered as Record<string, unknown> | undefined
        if (deadLetteredFilter?.$ne === true && doc.deadLettered === true) return false
        const or = filter.$or as Array<Record<string, unknown>> | undefined
        if (or) {
          return or.some((clause) => {
            if (clause.publishedAt === null) {
              return doc.publishedAt === null || doc.publishedAt === undefined
            }
            const publishedAt = clause.publishedAt as Record<string, unknown> | undefined
            if (publishedAt?.$exists === false) return doc.publishedAt === undefined
            if (publishedAt?.$exists === true) return doc.publishedAt !== undefined
            return true
          })
        }
        return true
      })
      return {
        sort() {
          return {
            limit(count: number) {
              return {
                lean: async () => filtered.slice(0, count),
              }
            },
          }
        },
      }
    },
    async findByIdAndUpdate(id: string, update: Record<string, unknown>) {
      const doc = docs.find((candidate) => candidate._id === id)
      if (!doc) return null
      const $set = update.$set as Record<string, unknown> | undefined
      const $inc = update.$inc as Record<string, number> | undefined
      const $unset = update.$unset as Record<string, unknown> | undefined
      if ($set) Object.assign(doc, $set)
      if ($inc) {
        for (const [key, delta] of Object.entries($inc)) {
          doc[key] = ((doc[key] as number) ?? 0) + delta
        }
      }
      if ($unset) {
        for (const key of Object.keys($unset)) delete doc[key]
      }
      return doc
    },
  }
  return { model, docs }
}

function createCapturingPublisher(failTimes = 0) {
  const published: Array<{ topic: string; key: string | null; value: string }> = []
  let failuresLeft = failTimes
  const publisher: EventPublisher = {
    async publish(topic, key, value) {
      if (failuresLeft > 0) {
        failuresLeft -= 1
        throw new Error('broker unavailable')
      }
      published.push({ topic, key, value })
    },
    async close() {},
  }
  return { publisher, published }
}

const occurredAt = new Date('2026-06-01T10:00:00.000Z')

function intakeDoc(overrides: Record<string, unknown> = {}): StoredDoc {
  return {
    _id: 'evt_1',
    type: 'claims.claim.received',
    memberId: 'mbr_1',
    coverageId: 'cov_1',
    claimId: 'clm_1',
    status: 'RECEIVED',
    occurredAt,
    publishedAt: null,
    publishAttempts: 0,
    ...overrides,
  }
}

describe('publishOutboxBatch', () => {
  it('publishes unpublished events and marks them published', async () => {
    const { model, docs } = createFakeModel([intakeDoc()])
    const { publisher, published } = createCapturingPublisher()

    const result = await publishOutboxBatch({ model, publisher })

    expect(result).toEqual({ scanned: 1, published: 1, failed: 0, deadLettered: 0 })
    expect(published).toHaveLength(1)
    expect(published[0]?.topic).toBe('ehim.claim.events.v1')
    expect(published[0]?.key).toBe('clm_1')
    const envelope = JSON.parse(published[0]?.value ?? '{}')
    expect(envelope.eventId).toBe('evt_1')
    expect(envelope.version).toBe(1)
    expect(docs[0]?.publishedAt).toBeInstanceOf(Date)
  })

  it('skips already-published events', async () => {
    const { model } = createFakeModel([
      intakeDoc({ publishedAt: new Date('2026-06-02T00:00:00.000Z') }),
    ])
    const { publisher, published } = createCapturingPublisher()

    const result = await publishOutboxBatch({ model, publisher })

    expect(result.scanned).toBe(0)
    expect(published).toHaveLength(0)
  })

  it('dead-letters schema-invalid events without blocking the queue', async () => {
    const { model, docs } = createFakeModel([
      intakeDoc({ _id: 'evt_bad', type: 'bogus.event' }),
      intakeDoc({ _id: 'evt_good' }),
    ])
    const { publisher, published } = createCapturingPublisher()

    const result = await publishOutboxBatch({ model, publisher })

    expect(result.deadLettered).toBe(1)
    expect(result.published).toBe(1)
    expect(docs[0]?.deadLettered).toBe(true)
    expect(docs[1]?.publishedAt).toBeInstanceOf(Date)
    expect(published).toHaveLength(1)
  })

  it('records attempts and stops the batch when publishing fails', async () => {
    const { model, docs } = createFakeModel([
      intakeDoc({ _id: 'evt_a' }),
      intakeDoc({ _id: 'evt_b', claimId: 'clm_2' }),
    ])
    const { publisher, published } = createCapturingPublisher(1)

    const result = await publishOutboxBatch({ model, publisher })

    expect(result.failed).toBe(1)
    expect(result.published).toBe(0)
    expect(published).toHaveLength(0)
    expect(docs[0]?.publishAttempts).toBe(1)
    expect(docs[0]?.lastPublishError).toBe('broker unavailable')
    expect(docs[0]?.publishedAt).toBeNull()
    expect(docs[1]?.publishAttempts ?? 0).toBe(0)
  })

  it('dead-letters events that exhaust publish attempts', async () => {
    const { model, docs } = createFakeModel([
      intakeDoc({ publishAttempts: 24 }),
    ])
    const { publisher } = createCapturingPublisher(1)

    const result = await publishOutboxBatch({ model, publisher })

    expect(result.deadLettered).toBe(1)
    expect(docs[0]?.deadLettered).toBe(true)
    expect(docs[0]?.publishAttempts).toBe(25)
  })
})
