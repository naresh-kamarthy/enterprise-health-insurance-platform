import mongoose, { Schema } from 'mongoose'
import {
  claimDecisionSourceSchema,
  claimSignalTypeSchema,
  claimStatusSchema,
  priorAuthorizationStatusSchema,
} from '@ehim/contracts'

const statusHistorySubSchema = new Schema(
  {
    status: { type: String, required: true },
    changedAt: { type: Date, required: true },
    changedBy: { type: String, required: true },
    note: { type: String, required: false, default: null },
  },
  { _id: false },
)

// coveredMember is encrypted as one JSON envelope because it contains member
// PII. Claim descriptions, signal details, and adjudication summaries are
// encrypted individually by the repository.

const priorAuthorizationSchema = new Schema(
  {
    _id: { type: String, required: true },
    reference: { type: String, required: true },
    memberId: { type: String, required: true },
    coverageId: { type: String, required: true },
    productId: { type: String, required: false, default: null },
    productName: { type: String, required: false, default: null },
    planVersionId: { type: String, required: false, default: null },
    userId: { type: String, required: true },
    providerId: { type: String, required: false, default: null },
    providerName: { type: String, required: false, default: null },
    procedureCode: { type: String, required: true },
    procedureDescription: { type: String, required: false, default: null },
    serviceDate: { type: Date, required: true },
    requestedAmountPaise: { type: Number, required: false, default: null },
    approvedAmountPaise: { type: Number, required: false, default: null },
    coveredMember: { type: Schema.Types.Mixed, required: false, default: null },
    status: {
      type: String,
      required: true,
      enum: priorAuthorizationStatusSchema.options,
      default: 'SUBMITTED',
    },
    statusHistory: { type: [statusHistorySubSchema], required: true },
    idempotencyKey: { type: String, required: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { timestamps: false, versionKey: false },
)

priorAuthorizationSchema.index({ userId: 1, createdAt: -1 })
priorAuthorizationSchema.index({ memberId: 1, createdAt: -1 })
priorAuthorizationSchema.index({ coverageId: 1 })
priorAuthorizationSchema.index({ providerId: 1, status: 1 })
priorAuthorizationSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true })
priorAuthorizationSchema.index({
  memberId: 1,
  coverageId: 1,
  procedureCode: 1,
  serviceDate: 1,
  status: 1,
})

const claimSignalSubSchema = new Schema(
  {
    id: { type: String, required: true },
    type: { type: String, required: true, enum: claimSignalTypeSchema.options },
    ruleId: { type: String, required: true },
    ruleVersion: { type: Number, required: true },
    confidence: { type: Number, required: true, min: 0, max: 1 },
    detail: { type: String, required: true },
    status: {
      type: String,
      required: true,
      enum: ['OPEN', 'ACKNOWLEDGED', 'DISMISSED'],
      default: 'OPEN',
    },
    raisedAt: { type: Date, required: true },
  },
  { _id: false },
)

// autoAdjudication is encrypted as one JSON envelope because reasons and the
// AI assessment summary can contain claim-specific free text.

const claimSchema = new Schema(
  {
    _id: { type: String, required: true },
    reference: { type: String, required: true },
    memberId: { type: String, required: true },
    coverageId: { type: String, required: true },
    productId: { type: String, required: false, default: null },
    productName: { type: String, required: false, default: null },
    planVersionId: { type: String, required: false, default: null },
    userId: { type: String, required: true },
    providerId: { type: String, required: false, default: null },
    providerName: { type: String, required: false, default: null },
    priorAuthorizationId: { type: String, required: false, default: null },
    serviceDateFrom: { type: Date, required: true },
    serviceDateTo: { type: Date, required: false, default: null },
    diagnosisCodes: { type: [String], required: true, default: [] },
    procedureCodes: { type: [String], required: true, default: [] },
    description: { type: String, required: false, default: null },
    claimedAmountPaise: { type: Number, required: true },
    approvedAmountPaise: { type: Number, required: false, default: null },
    deductiblePaise: { type: Number, required: false, default: null },
    copayPaise: { type: Number, required: false, default: null },
    payableAmountPaise: { type: Number, required: false, default: null },
    coveredMember: { type: Schema.Types.Mixed, required: false, default: null },
    status: {
      type: String,
      required: true,
      enum: claimStatusSchema.options,
      default: 'RECEIVED',
    },
    statusHistory: { type: [statusHistorySubSchema], required: true },
    signals: { type: [claimSignalSubSchema], required: true, default: [] },
    decisionSource: {
      type: String,
      required: false,
      default: null,
      enum: [...claimDecisionSourceSchema.options, null],
    },
    autoAdjudication: {
      type: Schema.Types.Mixed,
      required: false,
      default: null,
    },
    idempotencyKey: { type: String, required: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { timestamps: false, versionKey: false },
)

claimSchema.index({ userId: 1, createdAt: -1 })
claimSchema.index({ memberId: 1, createdAt: -1 })
claimSchema.index({ coverageId: 1 })
claimSchema.index({ coverageId: 1, status: 1 })
claimSchema.index({ providerId: 1, status: 1 })
claimSchema.index({ priorAuthorizationId: 1 })
claimSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true })
claimSchema.index({
  memberId: 1,
  coverageId: 1,
  serviceDateFrom: 1,
  serviceDateTo: 1,
  claimedAmountPaise: 1,
  status: 1,
})

const intakeEventSchema = new Schema(
  {
    _id: { type: String, required: true },
    type: { type: String, required: true },
    memberId: { type: String, required: true },
    coverageId: { type: String, required: true },
    priorAuthorizationId: { type: String, required: false },
    claimId: { type: String, required: false },
    status: { type: String, required: false },
    reference: { type: String, required: false },
    requestedAmountPaise: { type: Number, required: false },
    claimedAmountPaise: { type: Number, required: false },
    approvedAmountPaise: { type: Number, required: false },
    payableAmountPaise: { type: Number, required: false },
    occurredAt: { type: Date, required: true },
    publishedAt: { type: Date, required: false, default: null },
    publishAttempts: { type: Number, required: false, default: 0 },
    lastPublishError: { type: String, required: false, default: null },
    deadLettered: { type: Boolean, required: false, default: false },
  },
  { timestamps: false, versionKey: false },
)

intakeEventSchema.index({ priorAuthorizationId: 1 })
intakeEventSchema.index({ claimId: 1 })
intakeEventSchema.index({ occurredAt: 1 })

const intakeCounterSchema = new Schema(
  {
    _id: { type: String, required: true },
    seq: { type: Number, required: true, default: 0 },
  },
  { timestamps: false, versionKey: false },
)

export const PriorAuthorizationModel: any =
  mongoose.models.EhimPriorAuthorization ??
  mongoose.model('EhimPriorAuthorization', priorAuthorizationSchema)

export const ClaimModel: any =
  mongoose.models.EhimClaim ?? mongoose.model('EhimClaim', claimSchema)

export const IntakeEventModel: any =
  mongoose.models.EhimIntakeEvent ?? mongoose.model('EhimIntakeEvent', intakeEventSchema)

export const IntakeCounterModel: any =
  mongoose.models.EhimIntakeCounter ?? mongoose.model('EhimIntakeCounter', intakeCounterSchema)
