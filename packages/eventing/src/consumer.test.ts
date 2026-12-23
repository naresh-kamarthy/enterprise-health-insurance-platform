import { describe, expect, it } from 'vitest'
import {
  processConsumedMessage,
  type ConsumedMessage,
  type DeadLetterPublisher,
  type ProcessedEventStore,
} from './consumer.ts'

function createStore(initiallyClaimed = new Set<string>()) {
  const claimed = new Set(initiallyClaimed)
  const store: ProcessedEventStore = {
    async claim(eventId) {
      if (claimed.has(eventId)) return false
      claimed.add(eventId)
      return true
    },
    async release(eventId) {
      claimed.delete(eventId)
    },
  }
  return { store, claimed }
}

function createDlq() {
  const calls: Array<{ topic: string; reason: string; key: string | null }> = []
  const dlq: DeadLetterPublisher = {
    async publishDeadLetter(topic, message, reason) {
      calls.push({ topic, reason, key: message.key ?? null })
    },
  }
  return { dlq, calls }
}

const envelopeJson = JSON.stringify({
  eventId: 'evt_1',
  type: 'claims.claim.decided',
  version: 1,
  occurredAt: '2026-06-01T10:00:00.000Z',
  aggregateId: 'clm_1',
  memberId: 'mbr_1',
  coverageId: 'cov_1',
  payload: {
    memberId: 'mbr_1',
    coverageId: 'cov_1',
    claimId: 'clm_1',
    status: 'APPROVED',
  },
})

const message: ConsumedMessage = {
  topic: 'ehim.claim.events.v1',
  value: envelopeJson,
  key: 'clm_1',
}

const noSleep = () => Promise.resolve()

describe('processConsumedMessage', () => {
  it('processes a valid new event once', async () => {
    const { store } = createStore()
    const { dlq, calls } = createDlq()
    const handled: string[] = []

    const outcome = await processConsumedMessage(message, {
      store,
      handler: async (envelope) => {
        handled.push(envelope.eventId)
      },
      dlq,
      sleep: noSleep,
    })

    expect(outcome).toBe('processed')
    expect(handled).toEqual(['evt_1'])
    expect(calls).toHaveLength(0)
  })

  it('treats an already-claimed eventId as a duplicate', async () => {
    const { store } = createStore(new Set(['evt_1']))
    const { dlq, calls } = createDlq()
    let handled = 0

    const outcome = await processConsumedMessage(message, {
      store,
      handler: async () => {
        handled += 1
      },
      dlq,
      sleep: noSleep,
    })

    expect(outcome).toBe('duplicate')
    expect(handled).toBe(0)
    expect(calls).toHaveLength(0)
  })

  it('retries handler failures with backoff then dead-letters', async () => {
    const { store, claimed } = createStore()
    const { dlq, calls } = createDlq()
    let attempts = 0
    const sleeps: number[] = []

    const outcome = await processConsumedMessage(message, {
      store,
      handler: async () => {
        attempts += 1
        throw new Error('handler exploded')
      },
      dlq,
      maxAttempts: 3,
      baseDelayMs: 10,
      sleep: async (ms) => {
        sleeps.push(ms)
      },
    })

    expect(outcome).toBe('dead-lettered')
    expect(attempts).toBe(3)
    expect(sleeps).toEqual([10, 20])
    expect(calls).toEqual([
      { topic: 'ehim.claim.events.v1', reason: 'HANDLER_FAILED', key: 'clm_1' },
    ])
    // claim released so a replay can reprocess
    expect(claimed.has('evt_1')).toBe(false)
  })

  it('succeeds after a transient handler failure', async () => {
    const { store } = createStore()
    const { dlq, calls } = createDlq()
    let attempts = 0

    const outcome = await processConsumedMessage(message, {
      store,
      handler: async () => {
        attempts += 1
        if (attempts === 1) throw new Error('transient')
      },
      dlq,
      maxAttempts: 3,
      sleep: noSleep,
    })

    expect(outcome).toBe('processed')
    expect(attempts).toBe(2)
    expect(calls).toHaveLength(0)
  })

  it('dead-letters malformed payloads without claiming', async () => {
    const { store, claimed } = createStore()
    const { dlq, calls } = createDlq()

    const outcome = await processConsumedMessage(
      { topic: 'ehim.claim.events.v1', value: 'not-json', key: null },
      { store, handler: async () => {}, dlq, sleep: noSleep },
    )

    expect(outcome).toBe('dead-lettered')
    expect(calls).toEqual([
      { topic: 'ehim.claim.events.v1', reason: 'INVALID_EVENT', key: null },
    ])
    expect(claimed.size).toBe(0)
  })

  it('propagates when the DLQ publish itself fails', async () => {
    const { store, claimed } = createStore()
    const failingDlq: DeadLetterPublisher = {
      async publishDeadLetter() {
        throw new Error('dlq down')
      },
    }

    await expect(
      processConsumedMessage(message, {
        store,
        handler: async () => {
          throw new Error('handler exploded')
        },
        dlq: failingDlq,
        maxAttempts: 1,
        sleep: noSleep,
      }),
    ).rejects.toThrow('dlq down')
    // claim retained so the broker redelivery retries
    expect(claimed.has('evt_1')).toBe(true)
  })
})
