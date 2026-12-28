import mongoose, { Schema } from 'mongoose'
import {
  coveredRelationshipSchema,
  dependentRelationshipSchema,
  planVersionStatusSchema,
} from '@ehim/contracts'

const benefitRulesSchema = new Schema(
  {
    sumInsured: { type: Number, required: true, min: 0 },
    roomRentCapPerDay: { type: Number, default: null, min: 0 },
    copayPercent: { type: Number, required: true, min: 0, max: 100 },
    exclusions: { type: [String], default: [] },
  },
  { _id: false },
)

const ageBandLoadingSchema = new Schema(
  {
    minAge: { type: Number, required: true, min: 0, max: 120 },
    maxAge: { type: Number, required: true, min: 0, max: 120 },
    loadingBps: { type: Number, required: true, min: 0 },
  },
  { _id: false },
)

const dependentLoadingSchema = new Schema(
  {
    relationship: { type: String, required: true, enum: dependentRelationshipSchema.options },
    loadingBps: { type: Number, required: true, min: 0 },
  },
  { _id: false },
)

const eligibilityRulesSchema = new Schema(
  {
    minEntryAge: { type: Number, required: true, min: 0, max: 120 },
    maxEntryAge: { type: Number, required: true, min: 0, max: 120 },
    maxChildAge: { type: Number, default: null, min: 0, max: 120 },
    allowedRelationships: {
      type: [String],
      required: true,
      enum: coveredRelationshipSchema.options,
    },
    waitingPeriodDays: { type: Number, required: true, min: 0 },
  },
  { _id: false },
)

const premiumRulesSchema = new Schema(
  {
    basePremiumPaise: { type: Number, required: true, min: 1 },
    ageBandLoadings: { type: [ageBandLoadingSchema], default: [] },
    dependentLoadings: { type: [dependentLoadingSchema], default: [] },
    familyFloaterDiscountBps: { type: Number, required: true, min: 0, default: 0 },
    gstBps: { type: Number, required: true, min: 0, default: 0 },
  },
  { _id: false },
)

const planVersionSchema = new Schema(
  {
    _id: { type: String, required: true },
    productId: { type: String, required: true },
    version: { type: Number, required: true, min: 1 },
    status: { type: String, required: true, enum: planVersionStatusSchema.options, default: 'DRAFT' },
    effectiveFrom: { type: String, required: true },
    effectiveTo: { type: String, default: null },
    benefitRules: { type: benefitRulesSchema, required: true },
    eligibilityRules: { type: eligibilityRulesSchema, required: true },
    premiumRules: { type: premiumRulesSchema, required: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { timestamps: false, versionKey: false },
)

planVersionSchema.index({ productId: 1, version: 1 }, { unique: true })
planVersionSchema.index({ productId: 1, status: 1 })

export const PlanVersionModel: any =
  mongoose.models.EhimPlanVersion ?? mongoose.model('EhimPlanVersion', planVersionSchema)
