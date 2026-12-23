import mongoose, { Schema } from 'mongoose'
import { providerStatusSchema, providerTypeSchema } from '@ehim/contracts'

// contactEmail, contactPhone and address are field-level encrypted by the
// repository (see providers.mongoRepository.ts); they are stored as opaque
// ciphertext strings, so no case/trim setters may be applied here.
const providerSchema = new Schema(
  {
    _id: { type: String, required: true },
    ownerUserId: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    type: { type: String, required: true, enum: providerTypeSchema.options },
    status: { type: String, required: true, enum: providerStatusSchema.options, default: 'PENDING' },
    contactEmail: { type: String, default: null },
    contactPhone: { type: String, default: null },
    address: { type: String, default: null },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { timestamps: false, versionKey: false },
)

providerSchema.index({ status: 1, name: 1 })

export const ProviderModel: any =
  mongoose.models.EhimProvider ?? mongoose.model('EhimProvider', providerSchema)
