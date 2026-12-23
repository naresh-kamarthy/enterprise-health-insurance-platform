import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import type { CoverageStatus } from '@ehim/contracts'
import type { CoverageRepository } from './coverage.repository.ts'
import type {
  CoverageEventRecord,
  CoverageRecord,
  CreateRenewalNoticeInput,
  CreateCoverageInput,
  RenewalNoticeRecord,
} from './coverage.types.ts'
import { CoverageEventModel, CoverageModel, RenewalNoticeModel } from './infrastructure/mongoModels.ts'
import {
  decryptField,
  decryptOptionalField,
  encryptField,
} from '../../platform/fieldEncryption.ts'

type CoverageDocument = {
  _id: string
  memberId: string
  userId: string
  agentId?: string | null
  quoteId: string
  productId: string
  productName?: string | null
  planVersionId: string
  planVersion: number
  coverageType: CoverageRecord['coverageType']
  members: CoverageRecord['members'] | string
  premium: CoverageRecord['premium'] | string
  status: CoverageRecord['status']
  consents: (Omit<CoverageRecord['consents'][number], 'acceptedAt'> & {
    acceptedAt: string | Date
  })[]
  idempotencyKey: string
  coverageStart: Date
  coverageEnd: Date
  previousCoverageId: string | null
  activatedAt: Date | null
  renewalAcceptedAt?: Date | null
  cancelledAt?: Date | null
  cancellationReason?: string | null
  createdAt: Date
}

type RenewalNoticeDocument = {
  _id: string
  userId: string
  coverageId: string
  message: string
  renewalDate: Date
  daysBeforeRenewal: 30 | 7 | 1
  createdAt: Date
  readAt?: Date | null
}

function toCoverage(document: CoverageDocument): CoverageRecord {
  return {
    id: document._id,
    memberId: document.memberId,
    userId: document.userId,
    agentId: document.agentId ?? null,
    quoteId: document.quoteId,
    productId: document.productId,
    productName: document.productName ?? null,
    planVersionId: document.planVersionId,
    planVersion: document.planVersion,
    coverageType: document.coverageType,
    members: decryptField<CoverageRecord['members']>(document.members),
    premium: decryptField<CoverageRecord['premium']>(document.premium),
    status: document.status,
    consents: document.consents.map((consent) => ({
      ...consent,
      acceptedAt: consent.acceptedAt instanceof Date ? consent.acceptedAt.toISOString() : consent.acceptedAt,
    })),
    idempotencyKey: document.idempotencyKey,
    coverageStart: document.coverageStart,
    coverageEnd: document.coverageEnd,
    previousCoverageId: document.previousCoverageId ?? null,
    activatedAt: document.activatedAt ?? null,
    renewalAcceptedAt: document.renewalAcceptedAt ?? null,
    cancelledAt: document.cancelledAt ?? null,
    cancellationReason: decryptOptionalField<string>(document.cancellationReason),
    createdAt: document.createdAt,
  }
}

function toRenewalNotice(document: RenewalNoticeDocument): RenewalNoticeRecord {
  return {
    id: document._id,
    userId: document.userId,
    coverageId: document.coverageId,
    message: document.message,
    renewalDate: document.renewalDate,
    daysBeforeRenewal: document.daysBeforeRenewal,
    createdAt: document.createdAt,
    readAt: document.readAt ?? null,
  }
}

function coverageDocument(coverage: CreateCoverageInput) {
  const now = new Date()
  return {
    _id: `cov_${randomUUID()}`,
    memberId: coverage.memberId,
    userId: coverage.userId,
    agentId: coverage.agentId ?? null,
    quoteId: coverage.quoteId,
    productId: coverage.productId,
    productName: coverage.productName ?? null,
    planVersionId: coverage.planVersionId,
    planVersion: coverage.planVersion,
    coverageType: coverage.coverageType,
    members: encryptField(coverage.members),
    premium: encryptField(coverage.premium),
    status: 'ACTIVE' as const,
    consents: coverage.consents,
    idempotencyKey: coverage.idempotencyKey,
    coverageStart: coverage.coverageStart,
    coverageEnd: coverage.coverageEnd,
    previousCoverageId: coverage.previousCoverageId,
    activatedAt: now,
    renewalAcceptedAt: coverage.renewalAcceptedAt ?? null,
    cancelledAt: null,
    cancellationReason: null,
    createdAt: now,
  }
}

function outboxDocument(
  event: Omit<CoverageEventRecord, 'id' | 'occurredAt' | 'coverageId'>,
  coverageId: string,
  occurredAt: Date,
) {
  return {
    _id: `evt_${randomUUID()}`,
    type: event.type,
    coverageId,
    memberId: event.memberId,
    productId: event.productId,
    agentId: event.agentId ?? null,
    daysBeforeRenewal: event.daysBeforeRenewal,
    totalPremiumPaise:
      event.totalPremiumPaise == null
        ? undefined
        : encryptField(event.totalPremiumPaise),
    occurredAt,
  }
}

export class MongoCoverageRepository implements CoverageRepository {
  async createCoverageWithOutbox(
    coverage: CreateCoverageInput,
    event: Omit<CoverageEventRecord, 'id' | 'occurredAt' | 'coverageId'>,
  ) {
    const session = await mongoose.startSession()
    try {
      let created: CoverageRecord | undefined
      await session.withTransaction(async () => {
        const now = new Date()
        const document = coverageDocument(coverage)
        await CoverageModel.create([document], { session })
        await CoverageEventModel.create([outboxDocument(event, document._id, now)], { session })
        created = toCoverage(document)
      })
      if (!created) throw new Error('Coverage creation did not produce a record')
      return created
    } finally {
      await session.endSession()
    }
  }

  async renewCoverage(
    previousCoverageId: string,
    coverage: CreateCoverageInput,
    event: Omit<CoverageEventRecord, 'id' | 'occurredAt' | 'coverageId'>,
  ) {
    const session = await mongoose.startSession()
    try {
      let created: CoverageRecord | undefined
      await session.withTransaction(async () => {
        const now = new Date()
        const document = coverageDocument(coverage)

        const previous = await CoverageModel.findOneAndUpdate(
          { _id: previousCoverageId, status: 'ACTIVE' },
          { $set: { status: 'RENEWED' } },
          { session, returnDocument: 'after' },
        ).lean()
        if (!previous) {
          throw new Error(`Coverage ${previousCoverageId} is not renewable`)
        }

        await CoverageModel.create([document], { session })
        await CoverageEventModel.create([outboxDocument(event, document._id, now)], { session })
        created = toCoverage(document)
      })
      if (!created) throw new Error('Coverage renewal did not produce a record')
      return created
    } finally {
      await session.endSession()
    }
  }

  async transitionCoverageStatus(
    coverageId: string,
    fromStatuses: CoverageStatus[],
    toStatus: CoverageStatus,
    fields: { cancelledAt?: Date | null; cancellationReason?: string | null },
    event: Omit<CoverageEventRecord, 'id' | 'occurredAt' | 'coverageId'>,
  ) {
    const session = await mongoose.startSession()
    try {
      let updated: CoverageRecord | undefined
      await session.withTransaction(async () => {
        const now = new Date()
        const document: CoverageDocument | null = await CoverageModel.findOneAndUpdate(
          { _id: coverageId, status: { $in: fromStatuses } },
          {
            $set: {
              status: toStatus,
              cancelledAt: fields.cancelledAt ?? null,
              cancellationReason:
                fields.cancellationReason == null
                  ? null
                  : encryptField(fields.cancellationReason),
            },
          },
          { session, returnDocument: 'after' },
        ).lean()
        if (!document) return
        await CoverageEventModel.create(
          [outboxDocument(event, coverageId, now)],
          { session },
        )
        updated = toCoverage(document)
      })
      return updated
    } finally {
      await session.endSession()
    }
  }

  async findCoverageById(id: string) {
    const document: CoverageDocument | null = await CoverageModel.findById(id).lean()
    return document ? toCoverage(document) : undefined
  }

  async findCoverageByIdempotencyKey(userId: string, key: string) {
    const document: CoverageDocument | null = await CoverageModel.findOne({
      userId,
      idempotencyKey: key,
    })
      .lean()
    return document ? toCoverage(document) : undefined
  }

  async findCoverageByQuoteId(quoteId: string) {
    const document: CoverageDocument | null = await CoverageModel.findOne({ quoteId }).lean()
    return document ? toCoverage(document) : undefined
  }

  async findCoverageByPreviousCoverageId(previousCoverageId: string) {
    const document: CoverageDocument | null = await CoverageModel.findOne({
      previousCoverageId,
    })
      .lean()
    return document ? toCoverage(document) : undefined
  }

  async listCoveragesForUser(userId: string, limit: number) {
    const documents = await CoverageModel.find({ userId })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean()
    return documents.map((document: any) => toCoverage(document))
  }

  async listCoveragesForMember(
    memberId: string,
    productId: string | undefined,
    status: CoverageRecord['status'] | undefined,
  ) {
    const filter: Record<string, unknown> = { memberId }
    if (productId) filter.productId = productId
    if (status) filter.status = status
    const documents = await CoverageModel.find(filter).sort({ createdAt: -1 }).lean()
    return documents.map((document: any) => toCoverage(document))
  }

  async listCoveragesEndingBetween(from: Date, to: Date) {
    const documents = await CoverageModel.find({
      status: 'ACTIVE',
      coverageEnd: { $gte: from, $lte: to },
    })
      .sort({ coverageEnd: 1 })
      .lean()
    return documents.map((document: any) => toCoverage(document))
  }

  async createRenewalNoticeWithOutbox(
    notice: CreateRenewalNoticeInput,
    event: Omit<CoverageEventRecord, 'id' | 'occurredAt' | 'coverageId'>,
    coverageId: string,
  ) {
    const session = await mongoose.startSession()
    try {
      await session.withTransaction(async () => {
        const document = {
          _id: `rnt_${randomUUID()}`,
          ...notice,
          readAt: null,
        }
        await RenewalNoticeModel.create([document], { session })
        await CoverageEventModel.create(
          [outboxDocument(event, coverageId, notice.createdAt)],
          { session },
        )
      })
      return true
    } catch (error) {
      if (isDuplicateKeyError(error)) return false
      throw error
    } finally {
      await session.endSession()
    }
  }

  async listRenewalNotices(userId: string, unreadOnly: boolean, limit: number) {
    const filter: Record<string, unknown> = { userId }
    if (unreadOnly) filter.readAt = null
    const documents: RenewalNoticeDocument[] = await RenewalNoticeModel.find(filter)
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean()
    return documents.map(toRenewalNotice)
  }

  async markRenewalNoticeRead(userId: string, noticeId: string, readAt: Date) {
    const updated: RenewalNoticeDocument | null = await RenewalNoticeModel.findOneAndUpdate(
      { _id: noticeId, userId, readAt: null },
      { $set: { readAt } },
      { returnDocument: 'after' },
    ).lean()
    if (updated) return toRenewalNotice(updated)

    const existing: RenewalNoticeDocument | null = await RenewalNoticeModel.findOne({
      _id: noticeId,
      userId,
    }).lean()
    return existing ? toRenewalNotice(existing) : undefined
  }
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: number }).code === 11000
  )
}
