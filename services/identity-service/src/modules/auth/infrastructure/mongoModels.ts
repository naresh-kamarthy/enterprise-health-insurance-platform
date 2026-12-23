import mongoose, { Schema } from 'mongoose'
import { accountStatusSchema, platformRoles } from '@ehim/contracts'

const userSchema = new Schema(
  {
    _id: { type: String, required: true },
    // Encrypted at rest (AES-256-GCM ciphertext). Lookups go through
    // `emailLookup`, an HMAC token derived from the normalized email.
    email: { type: String, required: true },
    emailLookup: { type: String, sparse: true, unique: true },
    passwordHash: { type: String, required: true },
    displayName: { type: String, required: true },
    roles: { type: [String], required: true, enum: platformRoles },
    mfaEnabled: { type: Boolean, required: true, default: false },
    mfaSecret: { type: String, default: null },
    status: { type: String, required: true, enum: accountStatusSchema.options, default: 'ACTIVE' },
    emailVerified: { type: Boolean, required: true, default: true },
    profile: {
      type: new Schema(
        {
          dateOfBirth: { type: String, default: null },
          gender: { type: String, default: null },
          phone: { type: String, default: null },
          address: { type: Schema.Types.Mixed, default: null },
        },
        { _id: false },
      ),
      default: null,
    },
  },
  { timestamps: true, versionKey: false },
)

const refreshSessionSchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    replacedBySessionId: { type: String, default: null },
    userAgent: { type: String, default: null },
    ipAddress: { type: String, default: null },
    createdAt: { type: Date, required: true },
  },
  { timestamps: false, versionKey: false },
)

refreshSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

const passwordResetTokenSchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    createdAt: { type: Date, required: true },
  },
  { timestamps: false, versionKey: false },
)

passwordResetTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

const emailVerificationTokenSchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    codeHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    attempts: { type: Number, required: true, default: 0 },
    createdAt: { type: Date, required: true },
  },
  { timestamps: false, versionKey: false },
)

emailVerificationTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

const auditEventSchema = new Schema(
  {
    _id: { type: String, required: true },
    type: { type: String, required: true },
    subject: { type: String, default: null },
    occurredAt: { type: Date, required: true },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: false, versionKey: false },
)

auditEventSchema.index({ occurredAt: -1 })

export const UserModel: any =
  mongoose.models.EhimUser ?? mongoose.model('EhimUser', userSchema)
export const RefreshSessionModel: any =
  mongoose.models.EhimRefreshSession ?? mongoose.model('EhimRefreshSession', refreshSessionSchema)
export const PasswordResetTokenModel: any =
  mongoose.models.EhimPasswordResetToken ??
  mongoose.model('EhimPasswordResetToken', passwordResetTokenSchema)
export const EmailVerificationTokenModel: any =
  mongoose.models.EhimEmailVerificationToken ??
  mongoose.model('EhimEmailVerificationToken', emailVerificationTokenSchema)
export const AuditEventModel: any =
  mongoose.models.EhimAuditEvent ?? mongoose.model('EhimAuditEvent', auditEventSchema)
