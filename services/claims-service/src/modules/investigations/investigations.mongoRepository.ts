import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import {
  decryptField,
  decryptOptionalField,
  encryptField,
  encryptOptionalField,
} from '../../platform/fieldEncryption.ts'
import type { InvestigationRepository } from './investigations.repository.ts'
import type {
  CreateInvestigationInput,
  InvestigationEventRecord,
  InvestigationListFilter,
  InvestigationRecord,
  InvestigationUpdate,
  StoredInvestigationFinding,
  StoredInvestigationStatusHistoryEntry,
} from './investigations.types.ts'
import {
  InvestigationCounterModel,
  InvestigationEventModel,
  InvestigationModel,
} from './infrastructure/mongoModels.ts'

type InvestigationDocument = {
  _id: string
  reference: string
  subjectType: InvestigationRecord['subjectType']
  subjectId: string
  memberId: string
  providerId?: string | null
  userId: string
  status: InvestigationRecord['status']
  assignedTo?: string | null
  findings: StoredInvestigationFinding[]
  recommendation: InvestigationRecord['recommendation']
  recommendationNote?: string | null
  outcome?: InvestigationRecord['outcome']
  statusHistory: StoredInvestigationStatusHistoryEntry[]
  idempotencyKey: string
  createdAt: Date
  updatedAt: Date
}

/**
 * Converts a MongoDB document to an investigation record.
 * @param document - The MongoDB document representing the investigation.
 * @returns The investigation record.
 */
function toInvestigation(document: InvestigationDocument): InvestigationRecord {
  return {
    id: document._id,
    reference: document.reference,
    subjectType: document.subjectType,
    subjectId: document.subjectId,
    memberId: document.memberId,
    providerId: document.providerId ?? null,
    userId: document.userId,
    status: document.status,
    assignedTo: document.assignedTo ?? null,
    findings: (document.findings ?? []).map((finding) => ({
      ...finding,
      note: decryptField<string>(finding.note),
      createdAt: finding.createdAt.toISOString(),
    })),
    recommendation: document.recommendation,
    recommendationNote: decryptOptionalField<string>(document.recommendationNote),
    outcome: document.outcome ?? null,
    statusHistory: document.statusHistory.map((entry) => ({
      ...entry,
      note: decryptOptionalField<string>(entry.note),
      changedAt: entry.changedAt.toISOString(),
    })),
    idempotencyKey: document.idempotencyKey,
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
  }
}

/**
 * Creates an outbox document for an investigation event.
 * @param event - The investigation event record without 'id' and 'occurredAt'.
 * @param occurredAt - The timestamp when the event occurred.
 * @returns The outbox document.
 */
function outboxDocument(
  event: Omit<InvestigationEventRecord, 'id' | 'occurredAt'>,
  occurredAt: Date,
) {
  return {
    _id: `evt_${randomUUID()}`,
    type: event.type,
    investigationId: event.investigationId,
    subjectType: event.subjectType,
    subjectId: event.subjectId,
    memberId: event.memberId,
    status: event.status,
    reference: event.reference,
    recommendation: event.recommendation,
    outcome: event.outcome ?? null,
    occurredAt,
  }
}

/** * Generates the next unique reference for an investigation based on the current year.
 * @param session - The MongoDB client session for transaction management.
 * @param now - The current date and time.
 * @returns A promise resolving to the next unique reference string.
 */
async function nextReference(session: mongoose.ClientSession, now: Date) {
  const year = now.getUTCFullYear()
  const counter = await InvestigationCounterModel.findOneAndUpdate(
    { _id: `INV:${year}` },
    { $inc: { seq: 1 }, $setOnInsert: { _id: `INV:${year}` } },
    { upsert: true, returnDocument: 'after', session },
  ).lean()
  return `INV-${year}-${String(counter.seq).padStart(6, '0')}`
}

export class MongoInvestigationRepository implements InvestigationRepository {

  /** * Creates a new investigation along with an associated outbox event in a single transaction.
   * @param input - The input data for creating the investigation.
   * @param event - The investigation event record without 'id' and 'occurredAt'.
   * @returns A promise resolving to the created investigation record.
   */
  async createInvestigationWithOutbox(
    input: CreateInvestigationInput,
    event: Omit<InvestigationEventRecord, 'id' | 'occurredAt'>,
  ) {
    const session = await mongoose.startSession()
    try {
      let created: InvestigationRecord | undefined
      await session.withTransaction(async () => {
        const now = new Date()
        const investigation = {
          _id: `inv_${randomUUID()}`,
          reference: await nextReference(session, now),
          subjectType: input.subjectType,
          subjectId: input.subjectId,
          memberId: input.memberId,
          providerId: input.providerId,
          userId: input.userId,
          status: 'OPEN' as const,
          assignedTo: null,
          findings: [],
          recommendation: 'NONE' as const,
          recommendationNote: null,
          outcome: null,
          statusHistory: [
            {
              status: 'OPEN',
              changedAt: now,
              changedBy: input.userId,
              note: encryptField('Investigation opened'),
            },
          ],
          idempotencyKey: input.idempotencyKey,
          createdAt: now,
          updatedAt: now,
        }
        await InvestigationModel.create([investigation], { session })
        await InvestigationEventModel.create(
          [
            outboxDocument(
              { ...event, investigationId: investigation._id, reference: investigation.reference },
              now,
            ),
          ],
          { session },
        )
        created = toInvestigation(investigation)
      })
      if (!created) throw new Error('Investigation creation did not produce a record')
      return created
    } finally {
      await session.endSession()
    }
  }

  /** * Finds an investigation by its unique ID.
   * @param id - The unique ID of the investigation to find.
   * @returns A promise resolving to the investigation record or undefined if not found.
   */
  async findInvestigationById(id: string) {
    const document: InvestigationDocument | null = await InvestigationModel.findById(id).lean()
    return document ? toInvestigation(document) : undefined
  }

  /** * Finds an investigation by its idempotency key for a specific user.
   * @param userId - The ID of the user who created the investigation.
   * @param key - The idempotency key associated with the investigation.
   * @returns A promise resolving to the investigation record or undefined if not found.
   */
  async findInvestigationByIdempotencyKey(userId: string, key: string) {
    const document: InvestigationDocument | null = await InvestigationModel.findOne({
      userId,
      idempotencyKey: key,
    })
      .lean()
    return document ? toInvestigation(document) : undefined
  }

  /** * Finds an open investigation for a specific subject type and ID.
   * @param subjectType - The type of the subject (e.g., 'CLAIM', 'PRIOR_AUTHORIZATION').
   * @param subjectId - The unique ID of the subject.
   * @returns A promise resolving to the investigation record or undefined if not found.
   */
  async findOpenInvestigationForSubject(
    subjectType: InvestigationRecord['subjectType'],
    subjectId: string,
  ) {
    const document: InvestigationDocument | null = await InvestigationModel.findOne({
      subjectType,
      subjectId,
      status: { $in: ['OPEN', 'IN_PROGRESS', 'FINDINGS_RECORDED'] },
    })
      .lean()
    return document ? toInvestigation(document) : undefined
  }

  /** * Applies an update to an investigation, ensuring the current status matches one of the expected statuses.
   * @param id - The unique ID of the investigation to update.
   * @param fromStatuses - An array of expected current statuses for the investigation.
   * @param update - The update object containing the changes to apply.
   * @returns A promise resolving to the updated investigation record or undefined if not found.
   */
  async applyInvestigationUpdate(
    id: string,
    fromStatuses: InvestigationRecord['status'][],
    update: InvestigationUpdate,
  ) {
    const session = await mongoose.startSession()
    try {
      let updated: InvestigationRecord | undefined
      await session.withTransaction(async () => {
        const now = new Date()
        const $set: Record<string, unknown> = { updatedAt: now }
        const $push: Record<string, unknown> = {
          statusHistory: {
            ...update.historyEntry,
            note: encryptOptionalField(update.historyEntry.note),
          },
        }
        if (update.status !== undefined) $set.status = update.status
        if (update.assignedTo !== undefined) $set.assignedTo = update.assignedTo
        if (update.recommendation !== undefined) $set.recommendation = update.recommendation
        if (update.recommendationNote !== undefined) {
          $set.recommendationNote = encryptOptionalField(update.recommendationNote)
        }
        if (update.outcome !== undefined) $set.outcome = update.outcome
        if (update.finding) {
          $push.findings = { ...update.finding, note: encryptField(update.finding.note) }
        }

        const document: InvestigationDocument | null =
          await InvestigationModel.findOneAndUpdate(
            { _id: id, status: { $in: fromStatuses } },
            { $set, $push },
            { returnDocument: 'after', session },
          ).lean()
        if (!document) return
        if (update.event) {
          await InvestigationEventModel.create(
            [
              outboxDocument(
                {
                  ...update.event,
                  investigationId: id,
                  reference: document.reference,
                },
                now,
              ),
            ],
            { session },
          )
        }
        updated = toInvestigation(document)
      })
      return updated
    } finally {
      await session.endSession()
    }
  }

  /** * Lists investigations based on the provided filter criteria.
   * @param filter - The filter criteria for listing investigations.
   * @returns A promise resolving to an array of investigation records matching the filter.
   */
  async listInvestigations(filter: InvestigationListFilter) {
    const query: Record<string, unknown> = {}
    if (filter.subjectType) query.subjectType = filter.subjectType
    if (filter.subjectId) query.subjectId = filter.subjectId
    if (filter.status) query.status = filter.status
    if (filter.statuses) query.status = { $in: filter.statuses }
    if (filter.assignedTo) query.assignedTo = filter.assignedTo
    if (filter.createdBy) query.userId = filter.createdBy
    const documents: InvestigationDocument[] = await InvestigationModel.find(query)
      .sort({ createdAt: -1 })
      .limit(filter.limit)
      .lean()
    return documents.map(toInvestigation)
  }
}
