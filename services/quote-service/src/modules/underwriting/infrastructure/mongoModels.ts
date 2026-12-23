import mongoose, { Schema } from 'mongoose'
import {
  productCoverageTypeSchema,
  underwritingCaseStatusSchema,
} from '@ehim/contracts'

const coveredMemberSubSchema = new Schema(
  {
    memberRef: { type: String, required: true },
    fullName: { type: String, required: true },
    relationship: { type: String, required: true },
    dateOfBirth: { type: String, required: true },
    age: { type: Number, required: true },
    premiumPaise: { type: Number, required: true },
  },
  { _id: false },
)

const statusHistorySubSchema = new Schema(
  {
    status: { type: String, required: true },
    changedAt: { type: Date, required: true },
    changedBy: { type: String, required: true },
    changedByName: { type: String, required: false, default: null },
    note: { type: String, required: false, default: null },
  },
  { _id: false },
)

const underwritingCaseSchema = new Schema(
  {
    _id: { type: String, required: true },
    quoteId: { type: String, required: true },
    memberId: { type: String, required: true },
    userId: { type: String, required: true },
    agentId: { type: String, required: false, default: null },
    memberName: { type: String, required: false, default: null },
    productName: { type: String, required: false, default: null },
    agentName: { type: String, required: false, default: null },
    productId: { type: String, required: true },
    planVersionId: { type: String, required: true },
    planVersion: { type: Number, required: true },
    coverageType: { type: String, required: true, enum: productCoverageTypeSchema.options },
    members: { type: [coveredMemberSubSchema], required: true },
    totalPremiumPaise: { type: Number, required: true },
    currency: { type: String, required: true, enum: ['INR'], default: 'INR' },
    status: {
      type: String,
      required: true,
      enum: underwritingCaseStatusSchema.options,
      default: 'PENDING',
    },
    assignedTo: { type: String, required: false, default: null },
    assignedToName: { type: String, required: false, default: null },
    rationale: { type: String, required: false, default: null },
    decidedBy: { type: String, required: false, default: null },
    decidedByName: { type: String, required: false, default: null },
    decidedAt: { type: Date, required: false, default: null },
    statusHistory: { type: [statusHistorySubSchema], required: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { timestamps: false, versionKey: false },
)

underwritingCaseSchema.index({ status: 1, createdAt: -1 })
underwritingCaseSchema.index({ assignedTo: 1, status: 1 })
underwritingCaseSchema.index({ quoteId: 1 }, { unique: true })
underwritingCaseSchema.index({ memberId: 1 })

export const UnderwritingCaseModel: any =
  mongoose.models.EhimUnderwritingCase ??
  mongoose.model('EhimUnderwritingCase', underwritingCaseSchema)
