import { describe, expect, it } from 'vitest'
import {
  envelopeFromOutbox,
  parseEventEnvelope,
  topicForEnvelope,
  type OutboxRecord,
} from './envelope.ts'
import { platformEventTopics } from '@ehim/contracts'

const occurredAt = new Date('2026-06-01T10:00:00.000Z')

describe('envelopeFromOutbox', () => {
  it('maps an intake outbox row to a versioned envelope', () => {
    const record: OutboxRecord = {
      _id: 'evt_1',
      type: 'claims.claim.decided',
      memberId: 'mbr_1',
      coverageId: 'cov_1',
      claimId: 'clm_1',
      status: 'APPROVED',
      reference: 'CLM-2026-000001',
      occurredAt,
      publishedAt: null,
      publishAttempts: 0,
    }

    const envelope = envelopeFromOutbox(record)

    expect(envelope.eventId).toBe('evt_1')
    expect(envelope.version).toBe(1)
    expect(envelope.occurredAt).toBe('2026-06-01T10:00:00.000Z')
    expect(envelope.aggregateId).toBe('clm_1')
    expect(envelope.memberId).toBe('mbr_1')
    expect(envelope.coverageId).toBe('cov_1')
    expect(envelope.payload).toEqual({
      memberId: 'mbr_1',
      coverageId: 'cov_1',
      claimId: 'clm_1',
      status: 'APPROVED',
      reference: 'CLM-2026-000001',
    })
    expect(topicForEnvelope(envelope)).toBe(platformEventTopics.claim)
  })

  it('routes prior-authorization events to the authorization topic', () => {
    const envelope = envelopeFromOutbox({
      _id: 'evt_pa',
      type: 'claims.prior_authorization.submitted',
      memberId: 'mbr_1',
      coverageId: 'cov_1',
      priorAuthorizationId: 'pac_1',
      status: 'SUBMITTED',
      occurredAt,
    })
    expect(topicForEnvelope(envelope)).toBe(platformEventTopics.authorization)
    expect(envelope.aggregateId).toBe('pac_1')
  })

  it('routes coverage events to the coverage topic', () => {
    const envelope = envelopeFromOutbox({
      _id: 'evt_cov',
      type: 'coverage.enrollment.activated',
      coverageId: 'cov_1',
      memberId: 'mbr_1',
      productId: 'prd_1',
      occurredAt,
    })
    expect(topicForEnvelope(envelope)).toBe(platformEventTopics.coverage)
    expect(envelope.aggregateId).toBe('cov_1')
  })

  it('routes document events to the claim topic with document aggregate', () => {
    const envelope = envelopeFromOutbox({
      _id: 'evt_doc',
      type: 'claims.document.uploaded',
      documentId: 'doc_1',
      subjectType: 'CLAIM',
      subjectId: 'clm_1',
      memberId: 'mbr_1',
      status: 'CLEAN',
      occurredAt,
    })
    expect(topicForEnvelope(envelope)).toBe(platformEventTopics.claim)
    expect(envelope.aggregateId).toBe('doc_1')
  })

  it('rejects event types without a registered payload schema', () => {
    expect(() =>
      envelopeFromOutbox({
        _id: 'evt_x',
        type: 'unknown.event',
        occurredAt,
      }),
    ).toThrow('No payload schema')
  })

  it('rejects payloads that violate the registered schema', () => {
    expect(() =>
      envelopeFromOutbox({
        _id: 'evt_bad',
        type: 'claims.claim.decided',
        memberId: 'mbr_1',
        occurredAt,
      }),
    ).toThrow()
  })
})

describe('parseEventEnvelope', () => {
  const valid = JSON.stringify({
    eventId: 'evt_1',
    type: 'claims.claim.received',
    version: 1,
    occurredAt: '2026-06-01T10:00:00.000Z',
    aggregateId: 'clm_1',
    memberId: 'mbr_1',
    coverageId: 'cov_1',
    payload: {
      memberId: 'mbr_1',
      coverageId: 'cov_1',
      claimId: 'clm_1',
      status: 'RECEIVED',
    },
  })

  it('parses a valid serialized envelope', () => {
    const envelope = parseEventEnvelope(valid)
    expect(envelope.eventId).toBe('evt_1')
    expect(envelope.type).toBe('claims.claim.received')
  })

  it('accepts Buffer input', () => {
    expect(parseEventEnvelope(Buffer.from(valid)).eventId).toBe('evt_1')
  })

  it('rejects malformed JSON', () => {
    expect(() => parseEventEnvelope('not-json')).toThrow()
  })

  it('rejects envelopes with an unsupported version', () => {
    const bad = JSON.stringify({ ...JSON.parse(valid), version: 2 })
    expect(() => parseEventEnvelope(bad)).toThrow()
  })

  it('rejects payloads that violate the registered schema', () => {
    const bad = JSON.stringify({
      ...JSON.parse(valid),
      payload: { unexpected: true },
    })
    expect(() => parseEventEnvelope(bad)).toThrow()
  })
})
