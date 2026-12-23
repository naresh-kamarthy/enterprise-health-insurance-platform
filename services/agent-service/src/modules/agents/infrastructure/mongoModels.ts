import mongoose, { Schema } from 'mongoose'
import { agentStatusSchema } from '@ehim/contracts'

const statusHistorySubSchema = new Schema(
  {
    status: { type: String, required: true },
    changedAt: { type: Date, required: true },
    changedBy: { type: String, required: true },
    note: { type: String, required: false, default: null },
  },
  { _id: false },
)

const agentSchema = new Schema(
  {
    _id: { type: String, required: true },
    reference: { type: String, required: true },
    userId: { type: String, required: false, default: null },
    fullName: { type: String, required: true },
    email: { type: String, required: false, default: null },
    phone: { type: String, required: false, default: null },
    agencyId: { type: String, required: false, default: null },
    parentAgentId: { type: String, required: false, default: null },
    licenseNumber: { type: String, required: true },
    licenseExpiry: { type: Date, required: false, default: null },
    status: {
      type: String,
      required: true,
      enum: agentStatusSchema.options,
      default: 'PENDING',
    },
    territory: { type: String, required: false, default: null },
    productIds: { type: [String], required: true, default: [] },
    assignedMemberIds: { type: [String], required: true, default: [] },
    statusHistory: { type: [statusHistorySubSchema], required: true },
    createdBy: { type: String, required: true },
    idempotencyKey: { type: String, required: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { timestamps: false, versionKey: false },
)

agentSchema.index({ createdBy: 1, idempotencyKey: 1 }, { unique: true })
agentSchema.index(
  { userId: 1 },
  { unique: true, partialFilterExpression: { userId: { $type: 'string' } } },
)
agentSchema.index({ status: 1, agencyId: 1 })
agentSchema.index({ parentAgentId: 1 })
agentSchema.index({ assignedMemberIds: 1 })
agentSchema.index({ createdAt: -1 })

const agentEventSchema = new Schema(
  {
    _id: { type: String, required: true },
    type: { type: String, required: true },
    agentId: { type: String, required: true },
    reference: { type: String, required: true },
    status: { type: String, required: true },
    agencyId: { type: String, required: false, default: null },
    parentAgentId: { type: String, required: false, default: null },
    occurredAt: { type: Date, required: true },
    publishedAt: { type: Date, required: false, default: null },
    publishAttempts: { type: Number, required: false, default: 0 },
    lastPublishError: { type: String, required: false, default: null },
    deadLettered: { type: Boolean, required: false, default: false },
  },
  { timestamps: false, versionKey: false },
)

agentEventSchema.index({ agentId: 1 })
agentEventSchema.index({ occurredAt: 1 })

const agentCounterSchema = new Schema(
  {
    _id: { type: String, required: true },
    seq: { type: Number, required: true, default: 0 },
  },
  { timestamps: false, versionKey: false },
)

export const AgentModel: any =
  mongoose.models.EhimAgent ?? mongoose.model('EhimAgent', agentSchema)

export const AgentEventModel: any =
  mongoose.models.EhimAgentEvent ??
  mongoose.model('EhimAgentEvent', agentEventSchema)

export const AgentCounterModel: any =
  mongoose.models.EhimAgentCounter ??
  mongoose.model('EhimAgentCounter', agentCounterSchema)
