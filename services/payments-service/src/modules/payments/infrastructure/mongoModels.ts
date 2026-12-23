import mongoose, { Schema } from 'mongoose'
import { paymentProviderSchema, paymentStatusSchema } from '@ehim/contracts'

const statusHistorySubSchema = new Schema(
  {
    status: { type: String, required: true },
    changedAt: { type: Date, required: true },
    changedBy: { type: String, required: true },
    note: { type: String, required: false, default: null },
  },
  { _id: false },
)

// clientSecret, checkoutUrl, failureReason and statusHistory[].note are
// field-level encrypted by the repository (see payments.mongoRepository.ts);
// they are stored as opaque ciphertext strings. providerOrderId and
// providerPaymentId stay plaintext for webhook lookups.

const paymentSchema = new Schema(
  {
    _id: { type: String, required: true },
    reference: { type: String, required: true },
    memberId: { type: String, required: true },
    userId: { type: String, required: true },
    coverageId: { type: String, required: true },
    productId: { type: String, required: false, default: null },
    agentId: { type: String, required: false, default: null },
    kind: { type: String, required: true, enum: ['PREMIUM'] },
    amountPaise: { type: Number, required: true },
    currency: { type: String, required: true, default: 'INR' },
    status: {
      type: String,
      required: true,
      enum: paymentStatusSchema.options,
      default: 'PENDING',
    },
    provider: {
      type: String,
      required: true,
      enum: paymentProviderSchema.options,
    },
    providerOrderId: { type: String, required: false, default: null },
    providerPaymentId: { type: String, required: false, default: null },
    checkoutUrl: { type: String, required: false, default: null },
    clientSecret: { type: String, required: false, default: null },
    failureReason: { type: String, required: false, default: null },
    statusHistory: { type: [statusHistorySubSchema], required: true },
    createdBy: { type: String, required: true },
    idempotencyKey: { type: String, required: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { timestamps: false, versionKey: false },
)

paymentSchema.index({ createdBy: 1, idempotencyKey: 1 }, { unique: true })
paymentSchema.index({ providerOrderId: 1 }, { unique: true, sparse: true })
paymentSchema.index(
  { coverageId: 1 },
  { unique: true, partialFilterExpression: { status: 'PENDING' } },
)
paymentSchema.index({ memberId: 1, createdAt: -1 })
paymentSchema.index({ userId: 1, createdAt: -1 })
paymentSchema.index({ status: 1, createdAt: -1 })
paymentSchema.index({ createdAt: -1 })

const paymentEventSchema = new Schema(
  {
    _id: { type: String, required: true },
    type: { type: String, required: true },
    paymentId: { type: String, required: true },
    reference: { type: String, required: true },
    memberId: { type: String, required: true },
    coverageId: { type: String, required: true },
    productId: { type: String, required: false, default: null },
    agentId: { type: String, required: false, default: null },
    kind: { type: String, required: true },
    amountPaise: { type: Number, required: true },
    currency: { type: String, required: true, default: 'INR' },
    status: { type: String, required: true },
    provider: { type: String, required: true },
    providerPaymentId: { type: String, required: false, default: null },
    failureReason: { type: String, required: false, default: null },
    occurredAt: { type: Date, required: true },
    publishedAt: { type: Date, required: false, default: null },
    publishAttempts: { type: Number, required: false, default: 0 },
    lastPublishError: { type: String, required: false, default: null },
    deadLettered: { type: Boolean, required: false, default: false },
  },
  { timestamps: false, versionKey: false },
)

paymentEventSchema.index({ paymentId: 1 })
paymentEventSchema.index({ occurredAt: 1 })

const paymentCounterSchema = new Schema(
  {
    _id: { type: String, required: true },
    seq: { type: Number, required: true, default: 0 },
  },
  { timestamps: false, versionKey: false },
)

export const PaymentModel: any =
  mongoose.models.EhimPayment ?? mongoose.model('EhimPayment', paymentSchema)

export const PaymentEventModel: any =
  mongoose.models.EhimPaymentEvent ??
  mongoose.model('EhimPaymentEvent', paymentEventSchema)

export const PaymentCounterModel: any =
  mongoose.models.EhimPaymentCounter ??
  mongoose.model('EhimPaymentCounter', paymentCounterSchema)
