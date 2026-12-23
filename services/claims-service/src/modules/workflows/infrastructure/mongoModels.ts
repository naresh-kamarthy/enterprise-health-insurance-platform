import mongoose, { Schema } from 'mongoose'
import {
  workflowRunStatusSchema,
  workflowStepStatusSchema,
  workflowSubjectTypeSchema,
} from '@ehim/contracts'

const workflowStepSubSchema = new Schema(
  {
    stepId: { type: String, required: true },
    type: { type: String, required: true },
    status: {
      type: String,
      required: true,
      enum: workflowStepStatusSchema.options,
    },
    summary: { type: String, required: false, default: null },
    detail: { type: Schema.Types.Mixed, required: false, default: null },
  },
  { _id: false },
)

// steps[].summary and steps[].detail are field-level encrypted by the
// repository (see workflows.mongoRepository.ts); they are stored as opaque
// ciphertext strings.

const workflowRunSchema = new Schema(
  {
    _id: { type: String, required: true },
    workflowId: { type: String, required: true },
    workflowVersion: { type: Number, required: true },
    subjectType: {
      type: String,
      required: true,
      enum: workflowSubjectTypeSchema.options,
    },
    subjectId: { type: String, required: true },
    memberId: { type: String, required: false, default: null },
    claimId: { type: String, required: false, default: null },
    status: {
      type: String,
      required: true,
      enum: workflowRunStatusSchema.options,
    },
    trigger: { type: String, required: true, enum: ['EVENT', 'MANUAL'] },
    steps: { type: [workflowStepSubSchema], required: true, default: [] },
    startedAt: { type: Date, required: true },
    completedAt: { type: Date, required: false, default: null },
    createdAt: { type: Date, required: true },
  },
  { timestamps: false, versionKey: false },
)

workflowRunSchema.index({ subjectType: 1, subjectId: 1, createdAt: -1 })
workflowRunSchema.index({ claimId: 1, createdAt: -1 })
workflowRunSchema.index({ status: 1, createdAt: -1 })
workflowRunSchema.index({ workflowId: 1, createdAt: -1 })

export const WorkflowRunModel: any =
  mongoose.models.EhimWorkflowRun ??
  mongoose.model('EhimWorkflowRun', workflowRunSchema)
