import mongoose, { Schema } from 'mongoose'
import {
  documentStatusSchema,
  documentSubjectTypeSchema,
  documentVerificationVerdictSchema,
} from '@ehim/contracts'

const documentVerificationSubSchema = new Schema(
  {
    engine: { type: String, required: true },
    verdict: {
      type: String,
      required: true,
      enum: documentVerificationVerdictSchema.options,
    },
    confidence: { type: Number, required: true },
    summary: { type: String, required: true },
    flags: { type: [String], required: true, default: [] },
    verifiedAt: { type: Date, required: true },
  },
  { _id: false },
)

// fileName and verification.summary are field-level encrypted by the
// repository (see documents.mongoRepository.ts); they are stored as opaque
// ciphertext strings.

const documentSchema = new Schema(
  {
    _id: { type: String, required: true },
    reference: { type: String, required: true },
    subjectType: { type: String, required: true, enum: documentSubjectTypeSchema.options },
    subjectId: { type: String, required: true },
    memberId: { type: String, required: false, default: null },
    userId: { type: String, required: true },
    fileName: { type: String, required: true },
    contentType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    sha256: { type: String, required: true },
    storageKey: { type: String, required: true },
    status: { type: String, required: true, enum: documentStatusSchema.options },
    verification: {
      type: documentVerificationSubSchema,
      required: false,
      default: null,
    },
    idempotencyKey: { type: String, required: true },
    createdAt: { type: Date, required: true },
    scannedAt: { type: Date, required: false, default: null },
    supersededAt: { type: Date, required: false, default: null },
  },
  { timestamps: false, versionKey: false },
)

documentSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true })
documentSchema.index({ subjectType: 1, subjectId: 1, createdAt: -1 })
documentSchema.index({ memberId: 1, createdAt: -1 })
documentSchema.index({ subjectType: 1, subjectId: 1, sha256: 1 })

const documentEventSchema = new Schema(
  {
    _id: { type: String, required: true },
    type: { type: String, required: true },
    documentId: { type: String, required: true },
    subjectType: { type: String, required: true },
    subjectId: { type: String, required: true },
    memberId: { type: String, required: false, default: null },
    status: { type: String, required: false },
    occurredAt: { type: Date, required: true },
    publishedAt: { type: Date, required: false, default: null },
    publishAttempts: { type: Number, required: false, default: 0 },
    lastPublishError: { type: String, required: false, default: null },
    deadLettered: { type: Boolean, required: false, default: false },
  },
  { timestamps: false, versionKey: false },
)

documentEventSchema.index({ documentId: 1 })
documentEventSchema.index({ subjectType: 1, subjectId: 1 })
documentEventSchema.index({ occurredAt: 1 })

const documentCounterSchema = new Schema(
  {
    _id: { type: String, required: true },
    seq: { type: Number, required: true, default: 0 },
  },
  { timestamps: false, versionKey: false },
)

export const DocumentModel: any =
  mongoose.models.EhimDocument ?? mongoose.model('EhimDocument', documentSchema)

export const DocumentEventModel: any =
  mongoose.models.EhimDocumentEvent ?? mongoose.model('EhimDocumentEvent', documentEventSchema)

export const DocumentCounterModel: any =
  mongoose.models.EhimDocumentCounter ??
  mongoose.model('EhimDocumentCounter', documentCounterSchema)
