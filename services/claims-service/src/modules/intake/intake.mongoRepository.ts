import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import {
  OPEN_CLAIM_STATUSES,
  OPEN_PRIOR_AUTHORIZATION_STATUSES,
} from '@ehim/contracts'
import type { AutoAdjudication, ClaimCoveredMember, ClaimSignal } from '@ehim/contracts'
import type { IntakeRepository } from './intake.repository.ts'
import type {
  ClaimListFilter,
  ClaimRecord,
  CreateClaimInput,
  CreatePriorAuthorizationInput,
  IntakeEventRecord,
  IntakeStatusTransition,
  OverlappingClaimFilter,
  PriorAuthorizationListFilter,
  PriorAuthorizationRecord,
} from './intake.types.ts'
import {
  ClaimModel,
  IntakeCounterModel,
  IntakeEventModel,
  PriorAuthorizationModel,
} from './infrastructure/mongoModels.ts'
import {
  decryptField,
  decryptOptionalField,
  encryptField,
  encryptOptionalField,
} from '../../platform/fieldEncryption.ts'

type StatusHistoryDocument = {
  status: string
  changedAt: string | Date
  changedBy: string
  note?: string | null
}

type PriorAuthorizationDocument = {
  _id: string
  reference: string
  memberId: string
  coverageId: string
  productId?: string | null
  productName?: string | null
  planVersionId?: string | null
  userId: string
  providerId?: string | null
  providerName?: string | null
  procedureCode: string
  procedureDescription?: string | null
  serviceDate: Date
  requestedAmountPaise?: number | null
  approvedAmountPaise?: number | null
  coveredMember?: ClaimCoveredMember | string | null
  status: PriorAuthorizationRecord['status']
  statusHistory: StatusHistoryDocument[]
  idempotencyKey: string
  createdAt: Date
  updatedAt: Date
}

type ClaimSignalDocument = {
  id: string
  type: ClaimSignal['type']
  ruleId: string
  ruleVersion: number
  confidence: number
  detail: string
  status: ClaimSignal['status']
  raisedAt: Date | string
}

type AutoAdjudicationDocument = {
  engine: string
  engineVersion: number
  outcome: AutoAdjudication['outcome']
  reasons: string[]
  aiAssessment?: {
    recommendation: string
    confidence: number
    summary: string
  } | null
  decidedAt: Date | string
}

type ClaimDocument = {
  _id: string
  reference: string
  memberId: string
  coverageId: string
  productId?: string | null
  productName?: string | null
  planVersionId?: string | null
  userId: string
  providerId?: string | null
  providerName?: string | null
  priorAuthorizationId?: string | null
  serviceDateFrom: Date
  serviceDateTo?: Date | null
  diagnosisCodes: string[]
  procedureCodes: string[]
  description?: string | null
  claimedAmountPaise: number
  approvedAmountPaise?: number | null
  deductiblePaise?: number | null
  copayPaise?: number | null
  payableAmountPaise?: number | null
  coveredMember?: ClaimCoveredMember | string | null
  status: ClaimRecord['status']
  statusHistory: StatusHistoryDocument[]
  signals?: ClaimSignalDocument[]
  decisionSource?: ClaimRecord['decisionSource']
  autoAdjudication?: AutoAdjudicationDocument | string | null
  idempotencyKey: string
  createdAt: Date
  updatedAt: Date
}

/**
 * Converts an array of status history entries to the standard format.
 * @param entries - The status history entries to convert.
 * @returns The converted status history array.
 */
function toStatusHistory(entries: StatusHistoryDocument[]) {
  return entries.map((entry) => ({
    status: entry.status,
    changedAt: entry.changedAt instanceof Date ? entry.changedAt.toISOString() : entry.changedAt,
    changedBy: entry.changedBy,
    note: decryptOptionalField<string>(entry.note),
  }))
}

/** * Converts a PriorAuthorizationDocument to a PriorAuthorizationRecord.
 * @param document - The PriorAuthorizationDocument to convert.
 * @returns The corresponding PriorAuthorizationRecord.
 */
function toPriorAuthorization(document: PriorAuthorizationDocument): PriorAuthorizationRecord {
  return {
    id: document._id,
    reference: document.reference,
    memberId: document.memberId,
    coverageId: document.coverageId,
    productId: document.productId ?? null,
    productName: document.productName ?? null,
    planVersionId: document.planVersionId ?? null,
    userId: document.userId,
    providerId: document.providerId ?? null,
    providerName: document.providerName ?? null,
    procedureCode: document.procedureCode,
    procedureDescription: decryptOptionalField<string>(document.procedureDescription),
    serviceDate: document.serviceDate,
    requestedAmountPaise: document.requestedAmountPaise ?? null,
    approvedAmountPaise: document.approvedAmountPaise ?? null,
    coveredMember: decryptOptionalField<ClaimCoveredMember>(document.coveredMember),
    status: document.status,
    statusHistory: toStatusHistory(document.statusHistory),
    idempotencyKey: document.idempotencyKey,
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
  }
}

/** * Converts an array of ClaimSignalDocument entries to an array of ClaimSignal.
 * @param entries - The ClaimSignalDocument entries to convert.
 * @returns The corresponding array of ClaimSignal.
 */
function toClaimSignals(entries: ClaimSignalDocument[] | undefined): ClaimSignal[] {
  return (entries ?? []).map((entry) => ({
    id: entry.id,
    type: entry.type,
    ruleId: entry.ruleId,
    ruleVersion: entry.ruleVersion,
    confidence: entry.confidence,
    detail: decryptField<string>(entry.detail),
    status: entry.status,
    raisedAt:
      entry.raisedAt instanceof Date ? entry.raisedAt.toISOString() : entry.raisedAt,
  }))
}

/** * Converts an AutoAdjudicationDocument to the contract AutoAdjudication shape.
 * @param entry - The stored auto-adjudication record.
 * @returns The AutoAdjudication with an ISO decidedAt timestamp.
 */
function toAutoAdjudication(
  entry: AutoAdjudicationDocument,
): AutoAdjudication {
  return {
    engine: entry.engine,
    engineVersion: entry.engineVersion,
    outcome: entry.outcome,
    reasons: entry.reasons ?? [],
    aiAssessment: entry.aiAssessment ?? null,
    decidedAt:
      entry.decidedAt instanceof Date
        ? entry.decidedAt.toISOString()
        : entry.decidedAt,
  }
}

/** * Converts a ClaimDocument to a ClaimRecord.
 * @param document - The ClaimDocument to convert.
 * @returns The corresponding ClaimRecord.
 */
function toClaim(document: ClaimDocument): ClaimRecord {
  return {
    id: document._id,
    reference: document.reference,
    memberId: document.memberId,
    coverageId: document.coverageId,
    productId: document.productId ?? null,
    productName: document.productName ?? null,
    planVersionId: document.planVersionId ?? null,
    userId: document.userId,
    providerId: document.providerId ?? null,
    providerName: document.providerName ?? null,
    priorAuthorizationId: document.priorAuthorizationId ?? null,
    serviceDateFrom: document.serviceDateFrom,
    serviceDateTo: document.serviceDateTo ?? null,
    diagnosisCodes: document.diagnosisCodes ?? [],
    procedureCodes: document.procedureCodes ?? [],
    description: decryptOptionalField<string>(document.description),
    claimedAmountPaise: document.claimedAmountPaise,
    approvedAmountPaise: document.approvedAmountPaise ?? null,
    deductiblePaise: document.deductiblePaise ?? null,
    copayPaise: document.copayPaise ?? null,
    payableAmountPaise: document.payableAmountPaise ?? null,
    coveredMember: decryptOptionalField<ClaimCoveredMember>(document.coveredMember),
    status: document.status,
    statusHistory: toStatusHistory(document.statusHistory),
    signals: toClaimSignals(document.signals),
    decisionSource: document.decisionSource ?? null,
    autoAdjudication: document.autoAdjudication
      ? toAutoAdjudication(
          decryptField<AutoAdjudicationDocument>(document.autoAdjudication),
        )
      : null,
    idempotencyKey: document.idempotencyKey,
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
  }
}

/** * Creates an outbox document for an intake event.
 * @param event - The intake event data.
 * @param occurredAt - The timestamp when the event occurred.
 * @returns The outbox document representing the intake event.
 */
function outboxDocument(
  event: Omit<IntakeEventRecord, 'id' | 'occurredAt'>,
  occurredAt: Date,
) {
  return {
    _id: `evt_${randomUUID()}`,
    type: event.type,
    memberId: event.memberId,
    coverageId: event.coverageId,
    priorAuthorizationId: event.priorAuthorizationId,
    claimId: event.claimId,
    status: event.status,
    reference: event.reference,
    requestedAmountPaise: event.requestedAmountPaise,
    claimedAmountPaise: event.claimedAmountPaise,
    approvedAmountPaise: event.approvedAmountPaise,
    payableAmountPaise: event.payableAmountPaise,
    occurredAt,
  }
}

/** * Generates the next unique reference for a prior authorization or claim.
 * @param session - The MongoDB client session for transaction management.
 * @param prefix - The prefix indicating the type of reference ('PA' for prior authorization, 'CLM' for claim).
 * @param now - The current date and time.
 * @returns The next unique reference.
 */
async function nextReference(
  session: mongoose.ClientSession,
  prefix: 'PA' | 'CLM',
  now: Date,
) {
  const year = now.getUTCFullYear()
  const counter = await IntakeCounterModel.findOneAndUpdate(
    { _id: `${prefix}:${year}` },
    { $inc: { seq: 1 }, $setOnInsert: { _id: `${prefix}:${year}` } },
    { upsert: true, returnDocument: 'after', session },
  ).lean()
  return `${prefix}-${year}-${String(counter.seq).padStart(6, '0')}`
}

export class MongoIntakeRepository implements IntakeRepository {
  async createPriorAuthorizationWithOutbox(
    input: CreatePriorAuthorizationInput,
    event: Omit<IntakeEventRecord, 'id' | 'occurredAt'>,
  ) {
    const session = await mongoose.startSession()
    try {
      let created: PriorAuthorizationRecord | undefined
      await session.withTransaction(async () => {
        const now = new Date()
        const document = {
          _id: `pac_${randomUUID()}`,
          reference: await nextReference(session, 'PA', now),
          memberId: input.memberId,
          coverageId: input.coverageId,
          productId: input.productId,
          productName: input.productName ?? null,
          planVersionId: input.planVersionId,
          userId: input.userId,
          providerId: input.providerId,
          providerName: input.providerName ?? null,
          procedureCode: input.procedureCode,
          procedureDescription: encryptOptionalField(input.procedureDescription),
          serviceDate: input.serviceDate,
          requestedAmountPaise: input.requestedAmountPaise,
          approvedAmountPaise: null,
          coveredMember: encryptOptionalField(input.coveredMember),
          status: 'SUBMITTED' as const,
          statusHistory: [
            {
              status: 'SUBMITTED',
              changedAt: now,
              changedBy: input.userId,
              note: null,
            },
          ],
          idempotencyKey: input.idempotencyKey,
          createdAt: now,
          updatedAt: now,
        }
        await PriorAuthorizationModel.create([document], { session })
        await IntakeEventModel.create(
          [
            outboxDocument(
              {
                ...event,
                priorAuthorizationId: document._id,
                reference: document.reference,
              },
              now,
            ),
          ],
          { session },
        )
        created = toPriorAuthorization(document)
      })
      if (!created) throw new Error('Prior authorization creation did not produce a record')
      return created
    } finally {
      await session.endSession()
    }
  }

  /** * Creates a claim along with an outbox event in a single transaction.
   * @param input - The input data for creating the claim.
   * @param event - The intake event data to be recorded in the outbox.
   * @returns The created ClaimRecord.
   */
  async createClaimWithOutbox(
    input: CreateClaimInput,
    event: Omit<IntakeEventRecord, 'id' | 'occurredAt'>,
  ) {
    const session = await mongoose.startSession()
    try {
      let created: ClaimRecord | undefined
      await session.withTransaction(async () => {
        const now = new Date()
        const document = {
          _id: `clm_${randomUUID()}`,
          reference: await nextReference(session, 'CLM', now),
          memberId: input.memberId,
          coverageId: input.coverageId,
          productId: input.productId,
          productName: input.productName ?? null,
          planVersionId: input.planVersionId,
          userId: input.userId,
          providerId: input.providerId,
          providerName: input.providerName ?? null,
          priorAuthorizationId: input.priorAuthorizationId,
          serviceDateFrom: input.serviceDateFrom,
          serviceDateTo: input.serviceDateTo,
          diagnosisCodes: input.diagnosisCodes,
          procedureCodes: input.procedureCodes,
          description: encryptOptionalField(input.description),
          claimedAmountPaise: input.claimedAmountPaise,
          approvedAmountPaise: null,
          deductiblePaise: null,
          copayPaise: null,
          payableAmountPaise: null,
          coveredMember: encryptOptionalField(input.coveredMember),
          status: 'RECEIVED' as const,
          statusHistory: [
            {
              status: 'RECEIVED',
              changedAt: now,
              changedBy: input.userId,
              note: null,
            },
          ],
          signals: input.signals.map((signal) => ({
            ...signal,
            detail: encryptField(signal.detail),
            raisedAt: new Date(signal.raisedAt),
          })),
          decisionSource: null,
          autoAdjudication: null,
          idempotencyKey: input.idempotencyKey,
          createdAt: now,
          updatedAt: now,
        }
        await ClaimModel.create([document], { session })
        await IntakeEventModel.create(
          [
            outboxDocument(
              { ...event, claimId: document._id, reference: document.reference },
              now,
            ),
          ],
          { session },
        )
        created = toClaim(document)
      })
      if (!created) throw new Error('Claim creation did not produce a record')
      return created
    } finally {
      await session.endSession()
    }
  }

  /** * Finds a prior authorization by its ID.
   * @param id - The ID of the prior authorization to find.
   * @returns The PriorAuthorizationRecord if found, or undefined if not found.
   */
  async findPriorAuthorizationById(id: string) {
    const document: PriorAuthorizationDocument | null = await PriorAuthorizationModel.findById(id).lean()
    return document ? toPriorAuthorization(document) : undefined
  }

  /** * Finds a claim by its ID.
   * @param id - The ID of the claim to find.
   * @returns The ClaimRecord if found, or undefined if not found.
   */
  async findClaimById(id: string) {
    const document: ClaimDocument | null = await ClaimModel.findById(id).lean()
    return document ? toClaim(document) : undefined
  }

  /** * Finds a prior authorization by its idempotency key for a specific user.
   * @param userId - The ID of the user.
   * @param key - The idempotency key of the prior authorization.
   * @returns The PriorAuthorizationRecord if found, or undefined if not found.
   */
  async findPriorAuthorizationByIdempotencyKey(userId: string, key: string) {
    const document: PriorAuthorizationDocument | null = await PriorAuthorizationModel.findOne({
      userId,
      idempotencyKey: key,
    })
      .lean()
    return document ? toPriorAuthorization(document) : undefined
  }

  /** * Finds a claim by its idempotency key for a specific user.
   * @param userId - The ID of the user.
   * @param key - The idempotency key of the claim.
   * @returns The ClaimRecord if found, or undefined if not found.
   */
  async findClaimByIdempotencyKey(userId: string, key: string) {
    const document: ClaimDocument | null = await ClaimModel.findOne({
      userId,
      idempotencyKey: key,
    })
      .lean()
    return document ? toClaim(document) : undefined
  }

  /** * Finds an open prior authorization that matches the given criteria.
   * @param memberId - The ID of the member.
   * @param coverageId - The ID of the coverage.
   * @param procedureCode - The procedure code.
   * @param serviceDate - The service date.
   * @returns The PriorAuthorizationRecord if found, or undefined if not found.
   */
  async findOpenPriorAuthorizationDuplicate(
    memberId: string,
    coverageId: string,
    procedureCode: string,
    serviceDate: Date,
  ) {
    const document: PriorAuthorizationDocument | null = await PriorAuthorizationModel.findOne({
      memberId,
      coverageId,
      procedureCode,
      serviceDate,
      status: { $in: [...OPEN_PRIOR_AUTHORIZATION_STATUSES] },
    })
      .lean()
    return document ? toPriorAuthorization(document) : undefined
  }

  /** * Finds a duplicate claim that matches the given criteria.
   * @param memberId - The ID of the member.
   * @param coverageId - The ID of the coverage.
   * @param serviceDateFrom - The start date of the service period.
   * @param serviceDateTo - The end date of the service period.
   * @param claimedAmountPaise - The claimed amount in paise.
   * @returns The ClaimRecord if found, or undefined if not found.
   */
  async findDuplicateClaim(
    memberId: string,
    coverageId: string,
    serviceDateFrom: Date,
    serviceDateTo: Date | null,
    claimedAmountPaise: number,
  ) {
    const document: ClaimDocument | null = await ClaimModel.findOne({
      memberId,
      coverageId,
      serviceDateFrom,
      serviceDateTo,
      claimedAmountPaise,
      status: { $in: [...OPEN_CLAIM_STATUSES] },
    })
      .lean()
    return document ? toClaim(document) : undefined
  }

  /** * Lists prior authorizations based on the provided filter criteria.
   * @param filter - The filter criteria for listing prior authorizations.
   * @returns An array of PriorAuthorizationRecord matching the filter criteria.
   */
  async listPriorAuthorizations(filter: PriorAuthorizationListFilter) {
    const query: Record<string, unknown> = {}
    if (filter.userId) query.userId = filter.userId
    if (filter.memberId) query.memberId = filter.memberId
    if (filter.providerId) query.providerId = filter.providerId
    if (filter.statuses) query.status = { $in: filter.statuses }
    else if (filter.status) query.status = filter.status
    const documents: PriorAuthorizationDocument[] = await PriorAuthorizationModel.find(query)
      .sort({ createdAt: -1 })
      .limit(filter.limit)
      .lean()
    return documents.map(toPriorAuthorization)
  }

  /** * Lists claims based on the provided filter criteria.
   * @param filter - The filter criteria for listing claims.
   * @returns An array of ClaimRecord matching the filter criteria.
   */
  async listClaims(filter: ClaimListFilter) {
    const query: Record<string, unknown> = {}
    if (filter.userId) query.userId = filter.userId
    if (filter.memberId) query.memberId = filter.memberId
    if (filter.providerId) query.providerId = filter.providerId
    if (filter.statuses) query.status = { $in: filter.statuses }
    else if (filter.status) query.status = filter.status
    const documents: ClaimDocument[] = await ClaimModel.find(query)
      .sort({ createdAt: -1 })
      .limit(filter.limit)
      .lean()
    return documents.map(toClaim)
  }

  /** * Finds overlapping claims based on the provided filter criteria.
   * @param filter - The filter criteria for finding overlapping claims.
   * @returns An array of ClaimRecord that overlap with the specified criteria.
   */
  async findOverlappingClaims(filter: OverlappingClaimFilter) {
    const documents: ClaimDocument[] = await ClaimModel.find({
      memberId: filter.memberId,
      coverageId: filter.coverageId,
      serviceDateFrom: { $lte: filter.serviceDateTo },
      $or: [
        { serviceDateTo: { $gte: filter.serviceDateFrom } },
        {
          serviceDateTo: null,
          serviceDateFrom: { $gte: filter.serviceDateFrom },
        },
      ],
    })
      .sort({ createdAt: -1 })
      .limit(filter.limit)
      .lean()
    return documents.map(toClaim)
  }

  /** * Transitions the status of a prior authorization from one or more statuses to a new status.
   * @param id - The ID of the prior authorization to transition.
   * @param fromStatuses - An array of statuses from which the transition is allowed.
   * @param toStatus - The new status to transition to.
   * @param transition - The transition details.
   * @returns The updated PriorAuthorizationRecord or undefined if not found.
   */
  async transitionPriorAuthorization(
    id: string,
    fromStatuses: PriorAuthorizationRecord['status'][],
    toStatus: PriorAuthorizationRecord['status'],
    transition: IntakeStatusTransition,
  ) {
    const session = await mongoose.startSession()
    try {
      let updated: PriorAuthorizationRecord | undefined
      await session.withTransaction(async () => {
        const now = new Date()
        const $set: Record<string, unknown> = { status: toStatus, updatedAt: now }
        if (transition.approvedAmountPaise !== undefined) {
          $set.approvedAmountPaise = transition.approvedAmountPaise
        }
        const document: PriorAuthorizationDocument | null =
          await PriorAuthorizationModel.findOneAndUpdate(
            { _id: id, status: { $in: fromStatuses } },
            {
              $set,
              $push: {
                statusHistory: {
                  ...transition.historyEntry,
                  note: encryptOptionalField(transition.historyEntry.note),
                },
              },
            },
            { returnDocument: 'after', session },
          ).lean()
        if (!document) return
        if (transition.event) {
          await IntakeEventModel.create(
            [
              outboxDocument(
                {
                  ...transition.event,
                  priorAuthorizationId: id,
                  reference: document.reference,
                },
                now,
              ),
            ],
            { session },
          )
        }
        updated = toPriorAuthorization(document)
      })
      return updated
    } finally {
      await session.endSession()
    }
  }

  /** * Transitions the status of a claim from one or more statuses to a new status.
   * @param id - The ID of the claim to transition.
   * @param fromStatuses - An array of statuses from which the transition is allowed.
   * @param toStatus - The new status to transition to.
   * @param transition - The transition details.
   * @returns The updated ClaimRecord or undefined if not found.
   */
  async transitionClaim(
    id: string,
    fromStatuses: ClaimRecord['status'][],
    toStatus: ClaimRecord['status'],
    transition: IntakeStatusTransition,
  ) {
    const session = await mongoose.startSession()
    try {
      let updated: ClaimRecord | undefined
      await session.withTransaction(async () => {
        const now = new Date()
        const $set: Record<string, unknown> = { status: toStatus, updatedAt: now }
        if (transition.approvedAmountPaise !== undefined) {
          $set.approvedAmountPaise = transition.approvedAmountPaise
        }
        if (transition.settlement !== undefined) {
          $set.deductiblePaise = transition.settlement?.deductiblePaise ?? null
          $set.copayPaise = transition.settlement?.copayPaise ?? null
          $set.payableAmountPaise = transition.settlement?.payableAmountPaise ?? null
        }
        if (transition.decisionSource !== undefined) {
          $set.decisionSource = transition.decisionSource
        }
        if (transition.autoAdjudication !== undefined) {
          $set.autoAdjudication = transition.autoAdjudication
            ? {
                ...transition.autoAdjudication,
                decidedAt: new Date(transition.autoAdjudication.decidedAt),
              }
            : null
        }
        const document: ClaimDocument | null = await ClaimModel.findOneAndUpdate(
          { _id: id, status: { $in: fromStatuses } },
          {
            $set,
            $push: {
              statusHistory: {
                ...transition.historyEntry,
                note: encryptOptionalField(transition.historyEntry.note),
              },
            },
          },
          { returnDocument: 'after', session },
        ).lean()
        if (!document) return
        if (transition.event) {
          await IntakeEventModel.create(
            [
              outboxDocument(
                { ...transition.event, claimId: id, reference: document.reference },
                now,
              ),
            ],
            { session },
          )
        }
        updated = toClaim(document)
      })
      return updated
    } finally {
      await session.endSession()
    }
  }

  /** * Sums the insurer payout across decided claims for a coverage, used to
   * enforce the aggregate sum insured. Claims decided before settlement
   * fields existed fall back to their approved amount.
   */
  async sumCoveragePayout(coverageId: string, excludeClaimId: string) {
    const [result] = await ClaimModel.aggregate([
      {
        $match: {
          coverageId,
          _id: { $ne: excludeClaimId },
          status: { $in: ['APPROVED', 'PARTIALLY_APPROVED'] },
        },
      },
      {
        $group: {
          _id: null,
          total: {
            $sum: {
              $ifNull: [
                '$payableAmountPaise',
                { $ifNull: ['$approvedAmountPaise', 0] },
              ],
            },
          },
        },
      },
    ])
    return typeof result?.total === 'number' ? result.total : 0
  }

  /** * Counts claims and prior authorizations still in an open (non-terminal)
   * status for a coverage. Used by coverage-service to block policy
   * cancellation while intake is in flight.
   */
  async countOpenIntakeByCoverage(coverageId: string) {
    const [claims, priorAuthorizations] = await Promise.all([
      ClaimModel.countDocuments({
        coverageId,
        status: { $in: [...OPEN_CLAIM_STATUSES] },
      }),
      PriorAuthorizationModel.countDocuments({
        coverageId,
        status: { $in: [...OPEN_PRIOR_AUTHORIZATION_STATUSES] },
      }),
    ])
    return { claims, priorAuthorizations }
  }

  /** * Updates the status of a claim signal.
   * @param claimId - The ID of the claim containing the signal.
   * @param signalId - The ID of the signal to update.
   * @param status - The new status for the signal.
   * @returns A boolean indicating whether the signal was updated.
   */
  async updateClaimSignalStatus(
    claimId: string,
    signalId: string,
    status: 'ACKNOWLEDGED' | 'DISMISSED',
  ) {
    const result = await ClaimModel.updateOne(
      { _id: claimId, 'signals.id': signalId },
      { $set: { 'signals.$.status': status, updatedAt: new Date() } },
    )
    return result.matchedCount === 1
  }
}

