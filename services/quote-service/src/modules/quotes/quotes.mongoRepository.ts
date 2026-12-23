import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import type { QuotesRepository } from './quotes.repository.ts'
import type { CreateQuoteRecordInput, QuoteRecord } from './quotes.types.ts'
import type { NewUnderwritingCaseInput, UnderwritingCaseRecord } from '../underwriting/underwriting.types.ts'
import { QuoteModel } from './infrastructure/mongoModels.ts'
import { UnderwritingCaseModel } from '../underwriting/infrastructure/mongoModels.ts'
import {
  decryptOptionalField,
  decryptQuoteMembers,
  decryptStatusHistoryEntry,
  encryptOptionalField,
  encryptQuoteMembers,
  encryptStatusHistoryEntry,
} from '../../platform/fieldEncryption.ts'

type QuoteDocument = {
  _id: string
  memberId: string
  userId: string
  agentId?: string | null
  agentName?: string | null
  productId: string
  productName?: string | null
  planVersionId: string
  planVersion: number
  coverageType: QuoteRecord['coverageType']
  members: QuoteRecord['members']
  premium: QuoteRecord['premium']
  status: QuoteRecord['status']
  underwritingStatus?: QuoteRecord['underwritingStatus']
  underwritingCaseId?: string | null
  expiresAt: Date
  createdAt: Date
}

type UnderwritingCaseDocument = {
  _id: string
  quoteId: string
  memberId: string
  userId: string
  agentId?: string | null
  memberName?: string | null
  productName?: string | null
  agentName?: string | null
  productId: string
  planVersionId: string
  planVersion: number
  coverageType: UnderwritingCaseRecord['coverageType']
  members: UnderwritingCaseRecord['members']
  totalPremiumPaise: number
  currency: 'INR'
  status: UnderwritingCaseRecord['status']
  assignedTo?: string | null
  assignedToName?: string | null
  rationale?: string | null
  decidedBy?: string | null
  decidedByName?: string | null
  decidedAt?: Date | null
  statusHistory: UnderwritingCaseRecord['statusHistory']
  createdAt: Date
  updatedAt: Date
}

function effectiveStatus(record: QuoteRecord): QuoteRecord['status'] {
  if (record.status === 'QUOTED' && record.expiresAt.getTime() <= Date.now()) {
    return 'EXPIRED'
  }
  return record.status
}

function toQuote(document: QuoteDocument): QuoteRecord {
  const record: QuoteRecord = {
    id: document._id,
    memberId: document.memberId,
    userId: document.userId,
    agentId: document.agentId ?? null,
    agentName: decryptOptionalField(document.agentName),
    productId: document.productId,
    productName: document.productName ?? null,
    planVersionId: document.planVersionId,
    planVersion: document.planVersion,
    coverageType: document.coverageType,
    members: decryptQuoteMembers(document.members),
    premium: document.premium,
    status: document.status,
    underwritingStatus: document.underwritingStatus ?? 'NOT_REQUIRED',
    underwritingCaseId: document.underwritingCaseId ?? null,
    expiresAt: document.expiresAt,
    createdAt: document.createdAt,
  }
  return { ...record, status: effectiveStatus(record) }
}

export function toUnderwritingCase(document: UnderwritingCaseDocument): UnderwritingCaseRecord {
  return {
    id: document._id,
    quoteId: document.quoteId,
    memberId: document.memberId,
    userId: document.userId,
    agentId: document.agentId ?? null,
    memberName: decryptOptionalField(document.memberName),
    productName: document.productName ?? null,
    agentName: decryptOptionalField(document.agentName),
    productId: document.productId,
    planVersionId: document.planVersionId,
    planVersion: document.planVersion,
    coverageType: document.coverageType,
    members: decryptQuoteMembers(document.members),
    totalPremiumPaise: document.totalPremiumPaise,
    currency: document.currency ?? 'INR',
    status: document.status,
    assignedTo: document.assignedTo ?? null,
    assignedToName: decryptOptionalField(document.assignedToName),
    rationale: decryptOptionalField(document.rationale),
    decidedBy: document.decidedBy ?? null,
    decidedByName: decryptOptionalField(document.decidedByName),
    decidedAt: document.decidedAt ?? null,
    statusHistory: (document.statusHistory ?? []).map((entry) => ({
      ...decryptStatusHistoryEntry(entry),
      changedAt: entry.changedAt instanceof Date ? entry.changedAt : new Date(entry.changedAt),
    })),
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
  }
}

function quoteDocument(input: CreateQuoteRecordInput, id: string, now: Date): QuoteDocument {
  return {
    _id: id,
    memberId: input.memberId,
    userId: input.userId,
    agentId: input.agentId ?? null,
    agentName: encryptOptionalField(input.agentName),
    productId: input.productId,
    productName: input.productName ?? null,
    planVersionId: input.planVersionId,
    planVersion: input.planVersion,
    coverageType: input.coverageType,
    members: encryptQuoteMembers(input.members),
    premium: input.premium,
    status: 'QUOTED',
    underwritingStatus: 'NOT_REQUIRED',
    underwritingCaseId: null,
    expiresAt: input.expiresAt,
    createdAt: now,
  }
}

function caseDocument(
  seed: NewUnderwritingCaseInput,
  quoteId: string,
  caseId: string,
  now: Date,
): UnderwritingCaseDocument {
  return {
    _id: caseId,
    quoteId,
    memberId: seed.memberId,
    userId: seed.userId,
    agentId: seed.agentId,
    memberName: encryptOptionalField(seed.memberName),
    productName: seed.productName ?? null,
    agentName: encryptOptionalField(seed.agentName),
    productId: seed.productId,
    planVersionId: seed.planVersionId,
    planVersion: seed.planVersion,
    coverageType: seed.coverageType,
    members: encryptQuoteMembers(seed.members),
    totalPremiumPaise: seed.totalPremiumPaise,
    currency: 'INR',
    status: 'PENDING',
    assignedTo: null,
    assignedToName: null,
    rationale: null,
    decidedBy: null,
    decidedByName: null,
    decidedAt: null,
    statusHistory: [
      encryptStatusHistoryEntry({
        status: 'PENDING',
        changedAt: now,
        changedBy: seed.userId,
        changedByName: seed.createdByName ?? null,
        note: null,
      }),
    ],
    createdAt: now,
    updatedAt: now,
  }
}

const ACCEPTABLE_UNDERWRITING = ['NOT_REQUIRED', 'APPROVED'] as const

export class MongoQuotesRepository implements QuotesRepository {
  async createQuote(input: CreateQuoteRecordInput) {
    const document = quoteDocument(input, `quo_${randomUUID()}`, new Date())

    await QuoteModel.create(document)
    return toQuote(document)
  }

  async createQuoteWithUnderwritingCase(
    input: CreateQuoteRecordInput,
    seed: NewUnderwritingCaseInput,
  ) {
    const now = new Date()
    const quoteId = `quo_${randomUUID()}`
    const caseId = `uwc_${randomUUID()}`

    const quoteDoc = {
      ...quoteDocument(input, quoteId, now),
      underwritingStatus: 'PENDING' as const,
      underwritingCaseId: caseId,
    }
    const caseDoc = caseDocument(seed, quoteId, caseId, now)

    const session = await mongoose.startSession()
    try {
      await session.withTransaction(async () => {
        await QuoteModel.create([quoteDoc], { session })
        await UnderwritingCaseModel.create([caseDoc], { session })
      })
    } finally {
      await session.endSession()
    }

    return { quote: toQuote(quoteDoc), underwritingCase: toUnderwritingCase(caseDoc) }
  }

  async findQuoteById(id: string) {
    const document: QuoteDocument | null = await QuoteModel.findById(id).lean()
    return document ? toQuote(document) : undefined
  }

  async acceptQuote(id: string) {
    const updated = await QuoteModel.findOneAndUpdate(
      {
        _id: id,
        status: 'QUOTED',
        expiresAt: { $gt: new Date() },
        $or: [
          { underwritingStatus: { $in: [...ACCEPTABLE_UNDERWRITING] } },
          { underwritingStatus: { $exists: false } },
        ],
      },
      { $set: { status: 'ACCEPTED' } },
      { returnDocument: 'after' },
    ).lean()
    if (updated) return toQuote(updated)

    const existing: QuoteDocument | null = await QuoteModel.findById(id).lean()
    return existing ? toQuote(existing) : undefined
  }

  async listQuotesForUser(userId: string, limit: number) {
    const documents = await QuoteModel.find({ userId })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean()
    return documents.map((document: any) => toQuote(document))
  }

  async listQuotesForAgent(agentId: string, limit: number) {
    const documents = await QuoteModel.find({ agentId })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean()
    return documents.map((document: any) => toQuote(document))
  }

  async listAllQuotes(limit: number) {
    const documents = await QuoteModel.find({})
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean()
    return documents.map((document: any) => toQuote(document))
  }
}
