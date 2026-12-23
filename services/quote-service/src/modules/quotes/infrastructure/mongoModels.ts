import mongoose, { Schema } from 'mongoose'
import {
  productCoverageTypeSchema,
  quoteStatusSchema,
  underwritingStatusSchema,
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

const premiumSubSchema = new Schema(
  {
    basePremiumPaise: { type: Number, required: true },
    ageLoadingPaise: { type: Number, required: true },
    dependentLoadingPaise: { type: Number, required: true },
    subtotalPaise: { type: Number, required: true },
    floaterDiscountPaise: { type: Number, required: true },
    taxablePaise: { type: Number, required: true },
    gstBps: { type: Number, required: true },
    gstPaise: { type: Number, required: true },
    totalPremiumPaise: { type: Number, required: true },
  },
  { _id: false },
)

const quoteSchema = new Schema(
  {
    _id: { type: String, required: true },
    memberId: { type: String, required: true },
    userId: { type: String, required: true },
    agentId: { type: String, required: false, default: null },
    agentName: { type: String, required: false, default: null },
    productId: { type: String, required: true },
    productName: { type: String, required: false, default: null },
    planVersionId: { type: String, required: true },
    planVersion: { type: Number, required: true },
    coverageType: { type: String, required: true, enum: productCoverageTypeSchema.options },
    members: { type: [coveredMemberSubSchema], required: true },
    premium: { type: premiumSubSchema, required: true },
    status: { type: String, required: true, enum: quoteStatusSchema.options, default: 'QUOTED' },
    underwritingStatus: {
      type: String,
      required: true,
      enum: underwritingStatusSchema.options,
      default: 'NOT_REQUIRED',
    },
    underwritingCaseId: { type: String, required: false, default: null },
    expiresAt: { type: Date, required: true },
    createdAt: { type: Date, required: true },
  },
  { timestamps: false, versionKey: false },
)

quoteSchema.index({ userId: 1, createdAt: -1 })
quoteSchema.index({ memberId: 1 })
quoteSchema.index({ agentId: 1 })
quoteSchema.index({ expiresAt: 1 })

export const QuoteModel: any =
  mongoose.models.EhimQuote ?? mongoose.model('EhimQuote', quoteSchema)
