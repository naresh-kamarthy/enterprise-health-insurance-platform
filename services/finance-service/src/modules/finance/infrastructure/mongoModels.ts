import mongoose, { Schema } from 'mongoose'

// commissionRule.note and paymentFact.failureReason are field-level encrypted
// by the repository (see finance.mongoRepository.ts); stored as ciphertext.

const commissionRuleSchema = new Schema(
  {
    _id: { type: String, required: true },
    code: { type: String, required: true },
    version: { type: Number, required: true },
    status: { type: String, required: true, enum: ['DRAFT', 'ACTIVE', 'RETIRED'] },
    eventType: { type: String, required: true },
    productId: { type: String, required: false, default: null },
    rateBps: { type: Number, required: true },
    currency: { type: String, required: true, default: 'INR' },
    effectiveFrom: { type: Date, required: true },
    effectiveTo: { type: Date, required: false, default: null },
    note: { type: String, required: false, default: null },
    createdBy: { type: String, required: true },
    createdAt: { type: Date, required: true },
    activatedAt: { type: Date, required: false, default: null },
    retiredAt: { type: Date, required: false, default: null },
  },
  { timestamps: false, versionKey: false },
)

commissionRuleSchema.index({ code: 1, version: 1 }, { unique: true })
commissionRuleSchema.index({ status: 1, eventType: 1 })

const commissionLedgerSchema = new Schema(
  {
    _id: { type: String, required: true },
    ruleId: { type: String, required: true },
    ruleCode: { type: String, required: true },
    ruleVersion: { type: Number, required: true },
    eventType: { type: String, required: true },
    sourceType: {
      type: String,
      required: true,
      enum: ['COVERAGE_ENROLLMENT', 'CLAIM', 'PRIOR_AUTHORIZATION', 'PAYMENT'],
    },
    sourceId: { type: String, required: true },
    basisAmountPaise: { type: Number, required: true },
    rateBps: { type: Number, required: true },
    amountPaise: { type: Number, required: true },
    currency: { type: String, required: true, default: 'INR' },
    status: { type: String, required: true, enum: ['ACCRUED', 'PAID', 'VOID'] },
    memberId: { type: String, required: false, default: null },
    agentId: { type: String, required: false, default: null },
    occurredAt: { type: Date, required: true },
    createdAt: { type: Date, required: true },
  },
  { timestamps: false, versionKey: false },
)

commissionLedgerSchema.index({ ruleId: 1, sourceType: 1, sourceId: 1 }, { unique: true })
commissionLedgerSchema.index({ status: 1, occurredAt: 1 })
commissionLedgerSchema.index({ ruleCode: 1, occurredAt: 1 })

const coverageFactSchema = new Schema(
  {
    _id: { type: String, required: true },
    memberId: { type: String, required: true },
    productId: { type: String, required: true },
    agentId: { type: String, required: false, default: null },
    lastEventType: { type: String, required: true },
    firstOccurredAt: { type: Date, required: true },
    lastOccurredAt: { type: Date, required: true },
  },
  { timestamps: false, versionKey: false },
)

coverageFactSchema.index({ productId: 1, lastOccurredAt: 1 })
coverageFactSchema.index({ memberId: 1, lastOccurredAt: 1 })
coverageFactSchema.index({ agentId: 1, lastOccurredAt: 1 })

const claimFactSchema = new Schema(
  {
    _id: { type: String, required: true },
    kind: { type: String, required: true, enum: ['CLAIM', 'PRIOR_AUTHORIZATION'] },
    memberId: { type: String, required: true },
    coverageId: { type: String, required: true },
    reference: { type: String, required: false, default: null },
    status: { type: String, required: false, default: null },
    requestedAmountPaise: { type: Number, required: false, default: null },
    claimedAmountPaise: { type: Number, required: false, default: null },
    approvedAmountPaise: { type: Number, required: false, default: null },
    payableAmountPaise: { type: Number, required: false, default: null },
    firstOccurredAt: { type: Date, required: true },
    lastOccurredAt: { type: Date, required: true },
  },
  { timestamps: false, versionKey: false },
)

claimFactSchema.index({ kind: 1, status: 1, lastOccurredAt: 1 })
claimFactSchema.index({ memberId: 1, lastOccurredAt: 1 })
claimFactSchema.index({ coverageId: 1 })

const paymentFactSchema = new Schema(
  {
    _id: { type: String, required: true },
    reference: { type: String, required: false, default: null },
    memberId: { type: String, required: true },
    coverageId: { type: String, required: true },
    productId: { type: String, required: false, default: null },
    agentId: { type: String, required: false, default: null },
    kind: { type: String, required: true, enum: ['PREMIUM'] },
    amountPaise: { type: Number, required: true },
    currency: { type: String, required: true, default: 'INR' },
    status: {
      type: String,
      required: true,
      enum: ['PENDING', 'SUCCEEDED', 'FAILED', 'CANCELLED', 'REFUNDED'],
    },
    provider: { type: String, required: true },
    providerPaymentId: { type: String, required: false, default: null },
    failureReason: { type: String, required: false, default: null },
    lastEventType: { type: String, required: true },
    firstOccurredAt: { type: Date, required: true },
    lastOccurredAt: { type: Date, required: true },
  },
  { timestamps: false, versionKey: false },
)

paymentFactSchema.index({ status: 1, lastOccurredAt: 1 })
paymentFactSchema.index({ kind: 1, lastOccurredAt: 1 })
paymentFactSchema.index({ productId: 1, lastOccurredAt: 1 })
paymentFactSchema.index({ memberId: 1, lastOccurredAt: 1 })
paymentFactSchema.index({ agentId: 1, lastOccurredAt: 1 })
paymentFactSchema.index({ coverageId: 1 })

const processedEventSchema = new Schema(
  {
    _id: { type: String, required: true },
    claimedAt: { type: Date, required: true },
  },
  { timestamps: false, versionKey: false },
)

const financeExportSchema = new Schema(
  {
    _id: { type: String, required: true },
    report: { type: String, required: true },
    from: { type: Date, required: true },
    to: { type: Date, required: true },
    groupBy: { type: String, required: true },
    rowCount: { type: Number, required: true },
    exportedBy: { type: String, required: true },
    exportedAt: { type: Date, required: true },
    format: { type: String },
  },
  { timestamps: false, versionKey: false },
)

financeExportSchema.index({ exportedAt: -1 })

export const CommissionRuleModel: any =
  mongoose.models.EhimCommissionRule ??
  mongoose.model('EhimCommissionRule', commissionRuleSchema)

export const CommissionLedgerModel: any =
  mongoose.models.EhimCommissionLedger ??
  mongoose.model('EhimCommissionLedger', commissionLedgerSchema)

export const CoverageFactModel: any =
  mongoose.models.EhimFinanceCoverageFact ??
  mongoose.model('EhimFinanceCoverageFact', coverageFactSchema)

export const ClaimFactModel: any =
  mongoose.models.EhimFinanceClaimFact ??
  mongoose.model('EhimFinanceClaimFact', claimFactSchema)

export const PaymentFactModel: any =
  mongoose.models.EhimFinancePaymentFact ??
  mongoose.model('EhimFinancePaymentFact', paymentFactSchema)

export const FinanceProcessedEventModel: any =
  mongoose.models.EhimFinanceProcessedEvent ??
  mongoose.model('EhimFinanceProcessedEvent', processedEventSchema)

export const FinanceExportModel: any =
  mongoose.models.EhimFinanceExport ?? mongoose.model('EhimFinanceExport', financeExportSchema)
