import mongoose, { Schema } from 'mongoose'

const memberEventSchema = new Schema(
  {
    _id: { type: String, required: true },
    type: { type: String, required: true },
    aggregateId: { type: String, required: false, default: null },
    memberId: { type: String, required: true },
    coverageId: { type: String, required: false, default: null },
    occurredAt: { type: Date, required: true },
    receivedAt: { type: Date, required: true },
  },
  { timestamps: false, versionKey: false },
)

memberEventSchema.index({ memberId: 1, occurredAt: -1 })

const processedEventSchema = new Schema(
  {
    _id: { type: String, required: true },
    claimedAt: { type: Date, required: true },
  },
  { timestamps: false, versionKey: false },
)

export const MemberEventModel: any =
  mongoose.models.EhimMemberEvent ?? mongoose.model('EhimMemberEvent', memberEventSchema)

export const ProcessedEventModel: any =
  mongoose.models.EhimProcessedEvent ??
  mongoose.model('EhimProcessedEvent', processedEventSchema)
