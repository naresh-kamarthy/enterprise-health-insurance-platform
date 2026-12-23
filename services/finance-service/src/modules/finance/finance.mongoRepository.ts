import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import type { CommissionsSummary, FinanceReportQuery } from '@ehim/contracts'
import {
  decryptOptionalField,
  encryptOptionalField,
} from '../../platform/fieldEncryption.ts'
import {
  ClaimFactModel,
  CommissionLedgerModel,
  CommissionRuleModel,
  CoverageFactModel,
  FinanceExportModel,
  PaymentFactModel,
  FinanceProcessedEventModel,
} from './infrastructure/mongoModels.ts'
import type { FinanceRepository } from './finance.repository.ts'
import type {
  ClaimFact,
  CommissionLedgerRecord,
  CommissionRuleRecord,
  CoverageFact,
  CreateCommissionLedgerInput,
  CreateCommissionRuleInput,
  FinanceExportRecord,
  GroupedReportRow,
  PaymentFact,
} from './finance.types.ts'

function isDuplicateKeyError(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: number }).code === 11000
  )
}

function toRule(document: any): CommissionRuleRecord {
  return {
    id: document._id,
    code: document.code,
    version: document.version,
    status: document.status,
    eventType: document.eventType,
    productId: document.productId ?? null,
    rateBps: document.rateBps,
    currency: 'INR',
    effectiveFrom: document.effectiveFrom,
    effectiveTo: document.effectiveTo ?? null,
    note: decryptOptionalField<string>(document.note),
    createdBy: document.createdBy,
    createdAt: document.createdAt,
    activatedAt: document.activatedAt ?? null,
    retiredAt: document.retiredAt ?? null,
  }
}

function toLedger(document: any): CommissionLedgerRecord {
  return {
    id: document._id,
    ruleId: document.ruleId,
    ruleCode: document.ruleCode,
    ruleVersion: document.ruleVersion,
    eventType: document.eventType,
    sourceType: document.sourceType,
    sourceId: document.sourceId,
    basisAmountPaise: document.basisAmountPaise,
    rateBps: document.rateBps,
    amountPaise: document.amountPaise,
    currency: 'INR',
    status: document.status,
    memberId: document.memberId ?? null,
    agentId: document.agentId ?? null,
    occurredAt: document.occurredAt,
    createdAt: document.createdAt,
  }
}

function toExport(document: any): FinanceExportRecord {
  return {
    id: document._id,
    report: document.report,
    from: document.from,
    to: document.to,
    groupBy: document.groupBy,
    rowCount: document.rowCount,
    exportedBy: document.exportedBy,
    exportedAt: document.exportedAt,
    format: document.format ?? 'csv',
  }
}

function monthKeyExpression() {
  return { $dateToString: { format: '%Y-%m', date: '$lastOccurredAt' } }
}

function ledgerMonthKeyExpression() {
  return { $dateToString: { format: '%Y-%m', date: '$occurredAt' } }
}

async function groupRows(
  model: any,
  filter: FinanceReportQuery,
  keyExpression: unknown,
  amountExpression: unknown,
): Promise<GroupedReportRow[]> {
  const range = { $gte: new Date(filter.from), $lt: new Date(filter.to) }
  const pipeline: any[] = [
    { $match: { lastOccurredAt: range } },
    {
      $group: {
        _id: keyExpression,
        count: { $sum: 1 },
        ...(amountExpression ? { total: { $sum: amountExpression } } : {}),
      },
    },
    { $sort: { _id: 1 } },
  ]
  const results = await model.aggregate(pipeline)
  return results.map((row: any) => ({
    key: String(row._id ?? 'UNKNOWN'),
    count: row.count,
    totalPaise: amountExpression ? row.total : null,
  }))
}

async function groupLedgerRows(
  filter: FinanceReportQuery,
): Promise<GroupedReportRow[]> {
  const range = { $gte: new Date(filter.from), $lt: new Date(filter.to) }
  let keyExpression: unknown
  switch (filter.groupBy) {
    case 'status':
      keyExpression = '$status'
      break
    case 'type':
      keyExpression = '$ruleCode'
      break
    case 'kind':
      keyExpression = '$sourceType'
      break
    case 'member':
      keyExpression = { $ifNull: ['$memberId', 'UNKNOWN'] }
      break
    case 'agent':
      keyExpression = { $ifNull: ['$agentId', 'UNKNOWN'] }
      break
    case 'month':
      keyExpression = ledgerMonthKeyExpression()
      break
    default:
      keyExpression = '$status'
  }
  const results = await CommissionLedgerModel.aggregate([
    { $match: { occurredAt: range } },
    {
      $group: {
        _id: keyExpression,
        count: { $sum: 1 },
        total: { $sum: '$amountPaise' },
      },
    },
    { $sort: { _id: 1 } },
  ])
  return results.map((row: any) => ({
    key: String(row._id ?? 'UNKNOWN'),
    count: row.count,
    totalPaise: row.total,
  }))
}

export class MongoFinanceRepository implements FinanceRepository {
  async createCommissionRule(input: CreateCommissionRuleInput) {
    const session = await mongoose.startSession()
    try {
      let created: CommissionRuleRecord | undefined
      await session.withTransaction(async () => {
        const latest = await CommissionRuleModel.find({ code: input.code })
          .sort({ version: -1 })
          .limit(1)
          .session(session)
          .lean()
        const version = (latest[0]?.version ?? 0) + 1
        const now = new Date()
        const document = {
          _id: `rule_${randomUUID()}`,
          code: input.code,
          version,
          status: 'DRAFT',
          eventType: input.eventType,
          productId: input.productId,
          rateBps: input.rateBps,
          currency: 'INR',
          effectiveFrom: input.effectiveFrom,
          effectiveTo: input.effectiveTo,
          note: encryptOptionalField(input.note),
          createdBy: input.createdBy,
          createdAt: now,
          activatedAt: null,
          retiredAt: null,
        }
        await CommissionRuleModel.create([document], { session })
        created = toRule(document)
      })
      if (!created) throw new Error('Commission rule creation did not produce a record')
      return created
    } finally {
      await session.endSession()
    }
  }

  async activateCommissionRule(ruleId: string, activatedAt: Date) {
    const session = await mongoose.startSession()
    try {
      let updated: CommissionRuleRecord | undefined
      await session.withTransaction(async () => {
        const rule = await CommissionRuleModel.findById(ruleId).session(session).lean()
        if (!rule) return
        await CommissionRuleModel.updateMany(
          { code: rule.code, status: 'ACTIVE', _id: { $ne: ruleId } },
          { $set: { status: 'RETIRED', retiredAt: activatedAt } },
          { session },
        )
        const document = await CommissionRuleModel.findOneAndUpdate(
          { _id: ruleId, status: { $in: ['DRAFT', 'RETIRED'] } },
          { $set: { status: 'ACTIVE', activatedAt, retiredAt: null } },
          { session, returnDocument: 'after' },
        ).lean()
        if (document) updated = toRule(document)
      })
      return updated
    } finally {
      await session.endSession()
    }
  }

  async retireCommissionRule(ruleId: string, retiredAt: Date) {
    const document = await CommissionRuleModel.findOneAndUpdate(
      { _id: ruleId, status: 'ACTIVE' },
      { $set: { status: 'RETIRED', retiredAt } },
      { returnDocument: 'after' },
    ).lean()
    return document ? toRule(document) : undefined
  }

  async findCommissionRuleById(ruleId: string) {
    const document = await CommissionRuleModel.findById(ruleId).lean()
    return document ? toRule(document) : undefined
  }

  async listCommissionRules(filter: {
    code?: string
    status?: CommissionRuleRecord['status']
    limit: number
  }) {
    const query: Record<string, unknown> = {}
    if (filter.code) query.code = filter.code
    if (filter.status) query.status = filter.status
    const documents = await CommissionRuleModel.find(query)
      .sort({ code: 1, version: -1 })
      .limit(filter.limit)
      .lean()
    return documents.map(toRule)
  }

  async listActiveCommissionRules(eventType: string, at: Date) {
    const documents = await CommissionRuleModel.find({
      status: 'ACTIVE',
      eventType,
      effectiveFrom: { $lte: at },
      $or: [{ effectiveTo: null }, { effectiveTo: { $gt: at } }],
    }).lean()
    return documents.map(toRule)
  }

  async insertCommissionLedgerEntry(input: CreateCommissionLedgerInput) {
    try {
      await CommissionLedgerModel.create({
        _id: `com_${randomUUID()}`,
        ...input,
        status: input.status ?? 'ACCRUED',
        createdAt: new Date(),
      })
      return true
    } catch (error) {
      if (isDuplicateKeyError(error)) return false
      throw error
    }
  }

  async listCommissionLedger(filter: {
    ruleId?: string
    agentId?: string
    status?: CommissionLedgerRecord['status']
    from?: Date
    to?: Date
    limit: number
  }) {
    const query: Record<string, unknown> = {}
    if (filter.ruleId) query.ruleId = filter.ruleId
    if (filter.agentId) query.agentId = filter.agentId
    if (filter.status) query.status = filter.status
    if (filter.from || filter.to) {
      query.occurredAt = {
        ...(filter.from ? { $gte: filter.from } : {}),
        ...(filter.to ? { $lte: filter.to } : {}),
      }
    }
    const documents = await CommissionLedgerModel.find(query)
      .sort({ occurredAt: -1 })
      .limit(filter.limit)
      .lean()
    return documents.map(toLedger)
  }

  async commissionLedgerTotals(filter: {
    ruleId?: string
    agentId?: string
    status?: CommissionLedgerRecord['status']
    from?: Date
    to?: Date
  }): Promise<CommissionsSummary> {
    const query: Record<string, unknown> = {}
    if (filter.ruleId) query.ruleId = filter.ruleId
    if (filter.agentId) query.agentId = filter.agentId
    if (filter.status) query.status = filter.status
    if (filter.from || filter.to) {
      query.occurredAt = {
        ...(filter.from ? { $gte: filter.from } : {}),
        ...(filter.to ? { $lte: filter.to } : {}),
      }
    }
    const rows = await CommissionLedgerModel.aggregate([
      { $match: query },
      { $group: { _id: '$status', total: { $sum: '$amountPaise' } } },
    ])
    const summary: CommissionsSummary = { accruedPaise: 0, paidPaise: 0, voidPaise: 0 }
    for (const row of rows as Array<{ _id: string; total: number }>) {
      if (row._id === 'ACCRUED') summary.accruedPaise = row.total
      else if (row._id === 'PAID') summary.paidPaise = row.total
      else if (row._id === 'VOID') summary.voidPaise = row.total
    }
    return summary
  }

  async upsertCoverageFact(fact: CoverageFact) {
    await CoverageFactModel.updateOne(
      { _id: fact.coverageId },
      {
        $set: {
          memberId: fact.memberId,
          productId: fact.productId,
          agentId: fact.agentId,
          lastEventType: fact.lastEventType,
          lastOccurredAt: fact.lastOccurredAt,
        },
        $setOnInsert: { firstOccurredAt: fact.firstOccurredAt },
      },
      { upsert: true },
    )
  }

  async upsertClaimFact(fact: ClaimFact) {
    // Amount fields merge only when the incoming event carries them — a later
    // `decided` event must not erase the `claimed`/`requested` amounts stored
    // by the earlier intake event.
    const set: Record<string, unknown> = {
      kind: fact.kind,
      memberId: fact.memberId,
      coverageId: fact.coverageId,
      status: fact.status,
      lastOccurredAt: fact.lastOccurredAt,
    }
    if (fact.reference !== null) set.reference = fact.reference
    if (fact.requestedAmountPaise !== null) set.requestedAmountPaise = fact.requestedAmountPaise
    if (fact.claimedAmountPaise !== null) set.claimedAmountPaise = fact.claimedAmountPaise
    if (fact.approvedAmountPaise !== null) set.approvedAmountPaise = fact.approvedAmountPaise
    if (fact.payableAmountPaise !== null) set.payableAmountPaise = fact.payableAmountPaise
    await ClaimFactModel.updateOne(
      { _id: fact.aggregateId },
      {
        $set: set,
        $setOnInsert: { firstOccurredAt: fact.firstOccurredAt },
      },
      { upsert: true },
    )
  }

  async upsertPaymentFact(fact: PaymentFact) {
    await PaymentFactModel.updateOne(
      { _id: fact.paymentId },
      {
        $set: {
          reference: fact.reference,
          memberId: fact.memberId,
          coverageId: fact.coverageId,
          productId: fact.productId,
          agentId: fact.agentId,
          kind: fact.kind,
          amountPaise: fact.amountPaise,
          currency: fact.currency,
          status: fact.status,
          provider: fact.provider,
          providerPaymentId: fact.providerPaymentId,
          failureReason: encryptOptionalField(fact.failureReason),
          lastEventType: fact.lastEventType,
          lastOccurredAt: fact.lastOccurredAt,
        },
        $setOnInsert: { firstOccurredAt: fact.firstOccurredAt },
      },
      { upsert: true },
    )
  }

  coverageReportRows(filter: FinanceReportQuery) {
    let keyExpression: unknown
    switch (filter.groupBy) {
      case 'product':
        keyExpression = '$productId'
        break
      case 'member':
        keyExpression = '$memberId'
        break
      case 'month':
        keyExpression = monthKeyExpression()
        break
      default:
        keyExpression = '$productId'
    }
    return groupRows(CoverageFactModel, filter, keyExpression, null)
  }

  claimsReportRows(filter: FinanceReportQuery) {
    let keyExpression: unknown
    switch (filter.groupBy) {
      case 'type':
        keyExpression = '$kind'
        break
      case 'status':
        keyExpression = { $ifNull: ['$status', 'UNKNOWN'] }
        break
      case 'member':
        keyExpression = '$memberId'
        break
      case 'month':
        keyExpression = monthKeyExpression()
        break
      default:
        keyExpression = '$kind'
    }
    return groupRows(ClaimFactModel, filter, keyExpression, {
      $ifNull: [
        '$approvedAmountPaise',
        { $ifNull: ['$claimedAmountPaise', { $ifNull: ['$requestedAmountPaise', 0] }] },
      ],
    })
  }

  paymentsReportRows(filter: FinanceReportQuery) {
    let keyExpression: unknown
    switch (filter.groupBy) {
      case 'status':
        keyExpression = '$status'
        break
      case 'kind':
        keyExpression = '$kind'
        break
      case 'product':
        keyExpression = { $ifNull: ['$productId', 'UNKNOWN'] }
        break
      case 'member':
        keyExpression = '$memberId'
        break
      case 'agent':
        keyExpression = { $ifNull: ['$agentId', 'UNKNOWN'] }
        break
      case 'month':
        keyExpression = monthKeyExpression()
        break
      default:
        keyExpression = '$status'
    }
    return groupRows(PaymentFactModel, filter, keyExpression, '$amountPaise')
  }

  commissionsReportRows(filter: FinanceReportQuery) {
    return groupLedgerRows(filter)
  }

  async claimProcessedEvent(eventId: string) {
    try {
      await FinanceProcessedEventModel.create({ _id: eventId, claimedAt: new Date() })
      return true
    } catch (error) {
      if (isDuplicateKeyError(error)) return false
      throw error
    }
  }

  async releaseProcessedEvent(eventId: string) {
    await FinanceProcessedEventModel.deleteOne({ _id: eventId })
  }

  async createExportAudit(record: Omit<FinanceExportRecord, 'id'>) {
    const document = {
      _id: `fre_${randomUUID()}`,
      report: record.report,
      from: record.from,
      to: record.to,
      groupBy: record.groupBy,
      rowCount: record.rowCount,
      exportedBy: record.exportedBy,
      exportedAt: record.exportedAt,
      format: record.format,
    }
    await FinanceExportModel.create(document)
    return toExport(document)
  }

  async listExportAudits(limit: number) {
    const documents = await FinanceExportModel.find({})
      .sort({ exportedAt: -1 })
      .limit(limit)
      .lean()
    return documents.map(toExport)
  }
}
