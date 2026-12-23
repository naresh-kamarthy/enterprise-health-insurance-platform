import mongoose, { Schema } from 'mongoose'
import {
  investigationOutcomeSchema,
  investigationRecommendationSchema,
  investigationStatusSchema,
  investigationSubjectTypeSchema,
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

const investigationFindingSubSchema = new Schema(
  {
    id: { type: String, required: true },
    note: { type: String, required: true },
    signalId: { type: String, required: false, default: null },
    signalDisposition: {
      type: String,
      required: false,
      enum: ['ACKNOWLEDGED', 'DISMISSED'],
      default: null,
    },
    authorId: { type: String, required: true },
    createdAt: { type: Date, required: true },
  },
  { _id: false },
)

// findings[].note, recommendationNote and statusHistory[].note are field-level
// encrypted by the repository (see investigations.mongoRepository.ts); they are
// stored as opaque ciphertext strings.

const investigationSchema = new Schema(
  {
    _id: { type: String, required: true },
    reference: { type: String, required: true },
    subjectType: {
      type: String,
      required: true,
      enum: investigationSubjectTypeSchema.options,
    },
    subjectId: { type: String, required: true },
    memberId: { type: String, required: true },
    providerId: { type: String, required: false, default: null },
    userId: { type: String, required: true },
    status: {
      type: String,
      required: true,
      enum: investigationStatusSchema.options,
      default: 'OPEN',
    },
    assignedTo: { type: String, required: false, default: null },
    findings: { type: [investigationFindingSubSchema], required: true, default: [] },
    recommendation: {
      type: String,
      required: true,
      enum: investigationRecommendationSchema.options,
      default: 'NONE',
    },
    recommendationNote: { type: String, required: false, default: null },
    outcome: {
      type: String,
      required: false,
      enum: [...investigationOutcomeSchema.options, null],
      default: null,
    },
    statusHistory: { type: [statusHistorySubSchema], required: true },
    idempotencyKey: { type: String, required: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { timestamps: false, versionKey: false },
)

investigationSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true })
investigationSchema.index({ subjectType: 1, subjectId: 1, status: 1 })
investigationSchema.index({ memberId: 1, createdAt: -1 })
investigationSchema.index({ assignedTo: 1, status: 1 })
investigationSchema.index({ createdAt: -1 })

const investigationEventSchema = new Schema(
  {
    _id: { type: String, required: true },
    type: { type: String, required: true },
    investigationId: { type: String, required: true },
    subjectType: { type: String, required: true },
    subjectId: { type: String, required: true },
    memberId: { type: String, required: false, default: null },
    status: { type: String, required: true },
    reference: { type: String, required: true },
    recommendation: { type: String, required: false },
    outcome: { type: String, required: false, default: null },
    occurredAt: { type: Date, required: true },
    publishedAt: { type: Date, required: false, default: null },
    publishAttempts: { type: Number, required: false, default: 0 },
    lastPublishError: { type: String, required: false, default: null },
    deadLettered: { type: Boolean, required: false, default: false },
  },
  { timestamps: false, versionKey: false },
)

investigationEventSchema.index({ investigationId: 1 })
investigationEventSchema.index({ subjectType: 1, subjectId: 1 })
investigationEventSchema.index({ occurredAt: 1 })

const investigationCounterSchema = new Schema(
  {
    _id: { type: String, required: true },
    seq: { type: Number, required: true, default: 0 },
  },
  { timestamps: false, versionKey: false },
)

export const InvestigationModel: any =
  mongoose.models.EhimInvestigation ??
  mongoose.model('EhimInvestigation', investigationSchema)

export const InvestigationEventModel: any =
  mongoose.models.EhimInvestigationEvent ??
  mongoose.model('EhimInvestigationEvent', investigationEventSchema)

export const InvestigationCounterModel: any =
  mongoose.models.EhimInvestigationCounter ??
  mongoose.model('EhimInvestigationCounter', investigationCounterSchema)
