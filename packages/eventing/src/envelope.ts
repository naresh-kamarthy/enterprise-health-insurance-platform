import {
  EVENT_SCHEMA_VERSION,
  eventTopicForType,
  platformEventEnvelopeSchema,
  platformEventPayloadSchemas,
  type PlatformEventEnvelope,
} from '@ehim/contracts'

export type OutboxRecord = {
  _id: string
  type: string
  occurredAt: Date | string
  publishedAt?: Date | string | null
  publishAttempts?: number
  lastPublishError?: string | null
  [key: string]: unknown
}

const INTERNAL_FIELDS = new Set([
  '_id',
  'type',
  'occurredAt',
  'publishedAt',
  'publishAttempts',
  'lastPublishError',
  'deadLettered',
])

const AGGREGATE_ID_FIELDS = [
  'priorAuthorizationId',
  'claimId',
  'documentId',
  'coverageId',
  'paymentId',
] as const

function toIso(value: Date | string) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function payloadSchemaFor(type: string) {
  const schema = platformEventPayloadSchemas[type]
  if (!schema) {
    throw new Error(`No payload schema registered for event type "${type}"`)
  }
  return schema
}

export function envelopeFromOutbox(record: OutboxRecord): PlatformEventEnvelope {
  const payload: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(record)) {
    if (!INTERNAL_FIELDS.has(key)) payload[key] = value
  }
  payloadSchemaFor(record.type).parse(payload)

  const aggregateId =
    AGGREGATE_ID_FIELDS.map((field) => record[field]).find(
      (value): value is string => typeof value === 'string' && value.length > 0,
    ) ?? null

  return platformEventEnvelopeSchema.parse({
    eventId: record._id,
    type: record.type,
    version: EVENT_SCHEMA_VERSION,
    occurredAt: toIso(record.occurredAt),
    aggregateId,
    memberId: typeof record.memberId === 'string' ? record.memberId : null,
    coverageId: typeof record.coverageId === 'string' ? record.coverageId : null,
    payload,
  })
}

export function topicForEnvelope(envelope: PlatformEventEnvelope) {
  return eventTopicForType(envelope.type)
}

export function parseEventEnvelope(raw: string | Buffer): PlatformEventEnvelope {
  const text = Buffer.isBuffer(raw) ? raw.toString('utf8') : raw
  const json: unknown = JSON.parse(text)
  const envelope = platformEventEnvelopeSchema.parse(json)
  payloadSchemaFor(envelope.type).parse(envelope.payload)
  return envelope
}
