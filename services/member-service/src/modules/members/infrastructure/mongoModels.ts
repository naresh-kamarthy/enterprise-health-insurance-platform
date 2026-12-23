import mongoose, { Schema } from 'mongoose'
import { memberGenderSchema, memberStatusSchema, dependentRelationshipSchema, dependentStatusSchema } from '@ehim/contracts'

const memberSchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, unique: true },
    // PII fields below are stored as AES-256-GCM ciphertext at rest; the
    // repository encrypts on write and decrypts on read.
    fullName: { type: String, required: true },
    dateOfBirth: { type: String, default: null },
    gender: { type: String, required: true, enum: memberGenderSchema.options },
    phone: { type: String, default: null },
    email: { type: String, default: null },
    address: { type: Schema.Types.Mixed, default: null },
    status: { type: String, required: true, enum: memberStatusSchema.options, default: 'ACTIVE' },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { timestamps: false, versionKey: false },
)

const dependentSchema = new Schema(
  {
    _id: { type: String, required: true },
    memberId: { type: String, required: true, index: true },
    fullName: { type: String, required: true },
    relationship: { type: String, required: true, enum: dependentRelationshipSchema.options },
    dateOfBirth: { type: String, required: true },
    gender: { type: String, required: true, enum: memberGenderSchema.options },
    phone: { type: String, default: null },
    status: { type: String, required: true, enum: dependentStatusSchema.options, default: 'ACTIVE' },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { timestamps: false, versionKey: false },
)

dependentSchema.index({ memberId: 1, status: 1 })

export const MemberModel: any =
  mongoose.models.EhimMember ?? mongoose.model('EhimMember', memberSchema)
export const DependentModel: any =
  mongoose.models.EhimDependent ?? mongoose.model('EhimDependent', dependentSchema)
