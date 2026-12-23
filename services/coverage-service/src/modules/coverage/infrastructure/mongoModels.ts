import mongoose, { Schema } from 'mongoose'
import {
  coverageStatusSchema,
  productCoverageTypeSchema,
} from '@ehim/contracts'

const consentSubSchema = new Schema(
  {
    kind: { type: String, required: true },
    version: { type: String, required: true },
    acceptedAt: { type: Date, required: true },
  },
  { _id: false },
)

// members and premium are stored as authenticated ciphertext envelopes. The
// domain repository encrypts before writing and decrypts after reading, so
// covered-member PII and premium details are never persisted in plaintext.

const coverageSchema = new Schema(
  {
    _id: { type: String, required: true },
    memberId: { type: String, required: true },
    userId: { type: String, required: true },
    agentId: { type: String, required: false, default: null },
    quoteId: { type: String, required: true },
    productId: { type: String, required: true },
    productName: { type: String, required: false, default: null },
    planVersionId: { type: String, required: true },
    planVersion: { type: Number, required: true },
    coverageType: { type: String, required: true, enum: productCoverageTypeSchema.options },
    members: { type: Schema.Types.Mixed, required: true },
    premium: { type: Schema.Types.Mixed, required: true },
    status: { type: String, required: true, enum: coverageStatusSchema.options, default: 'ACTIVE' },
    consents: { type: [consentSubSchema], required: true },
    idempotencyKey: { type: String, required: true },
    coverageStart: { type: Date, required: true },
    coverageEnd: { type: Date, required: true },
    previousCoverageId: { type: String, required: false },
    activatedAt: { type: Date, required: false },
    renewalAcceptedAt: { type: Date, required: false, default: null },
    cancelledAt: { type: Date, required: false, default: null },
    cancellationReason: { type: String, required: false, default: null },
    createdAt: { type: Date, required: true },
  },
  { timestamps: false, versionKey: false },
)

coverageSchema.index({ userId: 1, createdAt: -1 })
coverageSchema.index({ memberId: 1, status: 1 })
coverageSchema.index({ quoteId: 1 }, { unique: true })
coverageSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true })
coverageSchema.index({ previousCoverageId: 1 })
coverageSchema.index({ status: 1, coverageEnd: 1 })

const coverageEventSchema = new Schema(
  {
    _id: { type: String, required: true },
    type: { type: String, required: true },
    coverageId: { type: String, required: true },
    memberId: { type: String, required: true },
    productId: { type: String, required: true },
    agentId: { type: String, required: false, default: null },
    daysBeforeRenewal: { type: Number, required: false },
    // Encrypted at rest; the outbox relay decrypts before publishing so the
    // versioned Kafka payload remains numeric.
    totalPremiumPaise: { type: Schema.Types.Mixed, required: false },
    occurredAt: { type: Date, required: true },
    publishedAt: { type: Date, required: false, default: null },
    publishAttempts: { type: Number, required: false, default: 0 },
    lastPublishError: { type: String, required: false, default: null },
    deadLettered: { type: Boolean, required: false, default: false },
  },
  { timestamps: false, versionKey: false },
)

coverageEventSchema.index({ coverageId: 1 })
coverageEventSchema.index({ occurredAt: 1 })

const renewalNoticeSchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true },
    coverageId: { type: String, required: true },
    message: { type: String, required: true },
    renewalDate: { type: Date, required: true },
    daysBeforeRenewal: { type: Number, required: true, enum: [30, 7, 1] },
    createdAt: { type: Date, required: true },
    readAt: { type: Date, required: false, default: null },
  },
  { timestamps: false, versionKey: false },
)

renewalNoticeSchema.index({ coverageId: 1, daysBeforeRenewal: 1 }, { unique: true })
renewalNoticeSchema.index({ userId: 1, createdAt: -1 })

export const CoverageModel: any =
  mongoose.models.EhimCoverage ?? mongoose.model('EhimCoverage', coverageSchema)

export const CoverageEventModel: any =
  mongoose.models.EhimCoverageEvent ?? mongoose.model('EhimCoverageEvent', coverageEventSchema)

export const RenewalNoticeModel: any =
  mongoose.models.EhimRenewalNotice ?? mongoose.model('EhimRenewalNotice', renewalNoticeSchema)
