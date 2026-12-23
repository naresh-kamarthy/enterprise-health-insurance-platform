import { MemberEventModel, ProcessedEventModel } from './infrastructure/mongoModels.ts'
import type { EventInboxRepository } from './eventInbox.repository.ts'
import type { MemberEventListFilter, MemberEventRecord } from './eventInbox.types.ts'

type MemberEventDocument = {
  _id: string
  type: string
  aggregateId?: string | null
  memberId: string
  coverageId?: string | null
  occurredAt: Date
  receivedAt: Date
}

function toRecord(document: MemberEventDocument): MemberEventRecord {
  return {
    id: document._id,
    type: document.type,
    aggregateId: document.aggregateId ?? null,
    memberId: document.memberId,
    coverageId: document.coverageId ?? null,
    occurredAt: document.occurredAt,
    receivedAt: document.receivedAt,
  }
}

function isDuplicateKeyError(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: number }).code === 11000
  )
}

export class MongoEventInboxRepository implements EventInboxRepository {
  async insertEvent(record: MemberEventRecord) {
    try {
      await MemberEventModel.create({
        _id: record.id,
        type: record.type,
        aggregateId: record.aggregateId,
        memberId: record.memberId,
        coverageId: record.coverageId,
        occurredAt: record.occurredAt,
        receivedAt: record.receivedAt,
      })
      return true
    } catch (error) {
      if (isDuplicateKeyError(error)) return false
      throw error
    }
  }

  async listEvents(filter: MemberEventListFilter) {
    const documents: MemberEventDocument[] = await MemberEventModel.find({
      memberId: filter.memberId,
    })
      .sort({ occurredAt: -1 })
      .limit(filter.limit)
      .lean()
    return documents.map(toRecord)
  }

  async claimProcessedEvent(eventId: string) {
    try {
      await ProcessedEventModel.create({ _id: eventId, claimedAt: new Date() })
      return true
    } catch (error) {
      if (isDuplicateKeyError(error)) return false
      throw error
    }
  }

  async releaseProcessedEvent(eventId: string) {
    await ProcessedEventModel.deleteOne({ _id: eventId })
  }
}
