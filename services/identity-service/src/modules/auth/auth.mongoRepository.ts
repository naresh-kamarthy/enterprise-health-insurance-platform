import { randomUUID } from 'node:crypto'
import type { MemberAddress, PrincipalProfile } from '@ehim/contracts'
import { fieldCipher } from '../../platform/fieldCipher.ts'
import type {
  AuthRepository,
  CreateEmailVerificationTokenInput,
  CreatePasswordResetTokenInput,
  CreateSessionInput,
  CreateUserInput,
  ReinstateRejectedUserInput,
} from './auth.repository.ts'
import type {
  AuditEvent,
  AuditEventType,
  AuthUser,
  EmailVerificationToken,
  PasswordResetToken,
  RefreshSession,
} from './auth.types.ts'
import {
  AuditEventModel,
  EmailVerificationTokenModel,
  PasswordResetTokenModel,
  RefreshSessionModel,
  UserModel,
} from './infrastructure/mongoModels.ts'

// PII fields are stored as AES-256-GCM ciphertext (`ehim-enc-v1:...`). Values
// written before field encryption was introduced are plaintext and pass
// through the decrypt helpers unchanged.
type StoredProfile = {
  dateOfBirth?: unknown
  gender: NonNullable<AuthUser['profile']>['gender']
  phone?: unknown
  address?: unknown
} | null

type UserDocument = {
  _id: string
  email: string
  emailLookup?: string | null
  passwordHash: string
  displayName: string
  roles: AuthUser['roles']
  mfaEnabled: boolean
  mfaSecret: string | null
  status: AuthUser['status']
  emailVerified: boolean
  profile: StoredProfile
}

const EMAIL_LOOKUP_CONTEXT = 'identity:user:email'

function normalizeEmail(email: string) {
  return email.toLowerCase()
}

function emailLookupFor(email: string) {
  return fieldCipher.deterministicLookup(normalizeEmail(email), EMAIL_LOOKUP_CONTEXT)
}

function encryptNullable(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null
  return fieldCipher.encrypt(value)
}

function decryptNullable<T>(value: unknown): T | null {
  if (value === null || value === undefined) return null
  return (typeof value === 'string' ? fieldCipher.decrypt(value) : value) as T
}

function encryptProfile(profile: PrincipalProfile | null | undefined): StoredProfile {
  if (!profile) return null
  return {
    dateOfBirth: encryptNullable(profile.dateOfBirth),
    gender: profile.gender,
    phone: encryptNullable(profile.phone),
    address: profile.address ? fieldCipher.encrypt(profile.address) : null,
  }
}

function toAuthProfile(profile: StoredProfile): PrincipalProfile | null {
  if (!profile) return null
  return {
    dateOfBirth: decryptNullable<string>(profile.dateOfBirth),
    gender: profile.gender,
    phone: decryptNullable<string>(profile.phone),
    address: decryptNullable<MemberAddress>(profile.address),
  }
}

function decryptField(value: string | null): string | null {
  if (value === null) return null
  return typeof value === 'string' ? (fieldCipher.decrypt(value) as string) : value
}

function toAuthUser(document: UserDocument): AuthUser {
  return {
    id: document._id,
    email: decryptField(document.email) ?? '',
    passwordHash: document.passwordHash,
    displayName: document.displayName,
    roles: document.roles,
    mfaEnabled: document.mfaEnabled,
    mfaSecret: decryptField(document.mfaSecret),
    status: document.status ?? 'ACTIVE',
    emailVerified: document.emailVerified ?? true,
    profile: toAuthProfile(document.profile ?? null),
  }
}

function toRefreshSession(document: {
  _id: string
  userId: string
  tokenHash: string
  expiresAt: Date
  revokedAt: Date | null
  replacedBySessionId: string | null
  userAgent?: string | null
  ipAddress?: string | null
  createdAt: Date
}): RefreshSession {
  return {
    id: document._id,
    userId: document.userId,
    tokenHash: document.tokenHash,
    expiresAt: document.expiresAt,
    revokedAt: document.revokedAt,
    replacedBySessionId: document.replacedBySessionId,
    userAgent: document.userAgent ?? null,
    ipAddress: document.ipAddress ?? null,
    createdAt: document.createdAt,
  }
}

function toPasswordResetToken(document: {
  _id: string
  userId: string
  tokenHash: string
  expiresAt: Date
  usedAt: Date | null
  createdAt: Date
}): PasswordResetToken {
  return {
    id: document._id,
    userId: document.userId,
    tokenHash: document.tokenHash,
    expiresAt: document.expiresAt,
    usedAt: document.usedAt,
    createdAt: document.createdAt,
  }
}

function toEmailVerificationToken(document: {
  _id: string
  userId: string
  codeHash: string
  expiresAt: Date
  usedAt: Date | null
  attempts: number
  createdAt: Date
}): EmailVerificationToken {
  return {
    id: document._id,
    userId: document.userId,
    codeHash: document.codeHash,
    expiresAt: document.expiresAt,
    usedAt: document.usedAt,
    attempts: document.attempts ?? 0,
    createdAt: document.createdAt,
  }
}

function toAuditEvent(document: {
  _id: string
  type: AuditEventType
  subject: string | null
  occurredAt: Date
  metadata: AuditEvent['metadata']
}): AuditEvent {
  return {
    id: document._id,
    type: document.type,
    subject: document.subject,
    occurredAt: document.occurredAt.toISOString(),
    metadata: document.metadata ?? {},
  }
}

export class MongoAuthRepository implements AuthRepository {
  async createUser(input: CreateUserInput) {
    const now = new Date()
    const normalizedEmail = normalizeEmail(input.email)
    const document = {
      _id: `usr_${randomUUID()}`,
      email: fieldCipher.encrypt(normalizedEmail),
      emailLookup: emailLookupFor(normalizedEmail),
      passwordHash: input.passwordHash,
      displayName: input.displayName,
      roles: input.roles,
      mfaEnabled: false,
      mfaSecret: null,
      status: input.status ?? 'ACTIVE',
      emailVerified: input.emailVerified ?? true,
      profile: encryptProfile(input.profile),
      createdAt: now,
      updatedAt: now,
    }

    await UserModel.create(document)
    return toAuthUser(document)
  }

  async reinstateRejectedUser(userId: string, input: ReinstateRejectedUserInput) {
    const document: UserDocument | null = await UserModel.findOneAndUpdate(
      { _id: userId, status: 'REJECTED' },
      {
        $set: {
          passwordHash: input.passwordHash,
          displayName: input.displayName,
          roles: input.roles,
          profile: encryptProfile(input.profile),
          status: 'PENDING',
          emailVerified: false,
          updatedAt: new Date(),
        },
      },
      { returnDocument: 'after' },
    ).lean()
    if (!document) throw new Error('Rejected user not found')
    return toAuthUser(document)
  }

  async listUsers() {
    const documents = await UserModel.find().sort({ createdAt: 1 }).lean()
    return documents.map((document: UserDocument) => toAuthUser(document))
  }

  async findUserByEmail(email: string) {
    const normalized = normalizeEmail(email)
    // `emailLookup` is the indexed HMAC token for encrypted emails; the
    // plaintext `email` equality branch keeps pre-encryption documents
    // resolvable until they are migrated.
    const document: UserDocument | null = await UserModel.findOne({
      $or: [{ emailLookup: emailLookupFor(normalized) }, { email: normalized }],
    }).lean()
    return document ? toAuthUser(document) : undefined
  }

  async findUserById(id: string) {
    const document: UserDocument | null = await UserModel.findById(id).lean()
    return document ? toAuthUser(document) : undefined
  }

  async setMfaSecret(userId: string, secret: string) {
    await UserModel.updateOne({ _id: userId }, { mfaSecret: fieldCipher.encrypt(secret), mfaEnabled: false })
  }

  async enableMfa(userId: string) {
    await UserModel.updateOne({ _id: userId, mfaSecret: { $ne: null } }, { mfaEnabled: true })
  }

  async createSession(input: CreateSessionInput) {
    const session = {
      _id: randomUUID(),
      userId: input.userId,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      revokedAt: null,
      replacedBySessionId: null,
      userAgent: input.userAgent ?? null,
      ipAddress: input.ipAddress ?? null,
      createdAt: new Date(),
    }

    await RefreshSessionModel.create(session)
    return toRefreshSession(session)
  }

  async findSessionByTokenHash(tokenHash: string) {
    const document = await RefreshSessionModel.findOne({ tokenHash }).lean()
    return document ? toRefreshSession(document) : undefined
  }

  async revokeSession(sessionId: string) {
    await RefreshSessionModel.updateOne({ _id: sessionId, revokedAt: null }, { revokedAt: new Date() })
  }

  async revokeSessionIfOwned(sessionId: string, userId: string) {
    const result = await RefreshSessionModel.updateOne(
      { _id: sessionId, userId, revokedAt: null },
      { revokedAt: new Date() },
    )
    return result.modifiedCount > 0
  }

  async listSessionsForUser(userId: string) {
    const documents = await RefreshSessionModel.find({
      userId,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean()

    return documents.map((document: any) => toRefreshSession(document))
  }

  async revokeAllUserSessions(userId: string) {
    await RefreshSessionModel.updateMany({ userId, revokedAt: null }, { revokedAt: new Date() })
  }

  async createPasswordResetToken(input: CreatePasswordResetTokenInput) {
    const now = new Date()
    // Only the most recent reset link stays usable.
    await PasswordResetTokenModel.updateMany(
      { userId: input.userId, usedAt: null },
      { usedAt: now },
    )
    const document = {
      _id: randomUUID(),
      userId: input.userId,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      usedAt: null,
      createdAt: now,
    }

    await PasswordResetTokenModel.create(document)
    return toPasswordResetToken(document)
  }

  async findActivePasswordResetToken(tokenHash: string) {
    const document = await PasswordResetTokenModel.findOne({
      tokenHash,
      usedAt: null,
      expiresAt: { $gt: new Date() },
    }).lean()
    return document ? toPasswordResetToken(document) : undefined
  }

  async consumePasswordResetToken(id: string) {
    await PasswordResetTokenModel.updateOne({ _id: id, usedAt: null }, { usedAt: new Date() })
  }

  async updateUserPassword(userId: string, passwordHash: string) {
    await UserModel.updateOne({ _id: userId }, { passwordHash })
  }

  async createEmailVerificationToken(input: CreateEmailVerificationTokenInput) {
    const now = new Date()
    // Only the most recent verification code stays usable.
    await EmailVerificationTokenModel.updateMany(
      { userId: input.userId, usedAt: null },
      { usedAt: now },
    )
    const document = {
      _id: randomUUID(),
      userId: input.userId,
      codeHash: input.codeHash,
      expiresAt: input.expiresAt,
      usedAt: null,
      attempts: 0,
      createdAt: now,
    }

    await EmailVerificationTokenModel.create(document)
    return toEmailVerificationToken(document)
  }

  async findActiveEmailVerificationToken(userId: string) {
    const document = await EmailVerificationTokenModel.findOne({
      userId,
      usedAt: null,
      expiresAt: { $gt: new Date() },
    }).lean()
    return document ? toEmailVerificationToken(document) : undefined
  }

  async consumeEmailVerificationToken(id: string) {
    await EmailVerificationTokenModel.updateOne({ _id: id, usedAt: null }, { usedAt: new Date() })
  }

  async incrementEmailVerificationAttempts(id: string) {
    await EmailVerificationTokenModel.updateOne({ _id: id }, { $inc: { attempts: 1 } })
  }

  async markEmailVerified(userId: string) {
    await UserModel.updateOne({ _id: userId }, { emailVerified: true })
  }

  async setUserStatus(userId: string, status: AuthUser['status']) {
    await UserModel.updateOne({ _id: userId }, { status })
  }

  async recordAuditEvent(input: {
    type: AuditEventType
    subject: string | null
    metadata?: AuditEvent['metadata']
  }) {
    await AuditEventModel.create({
      _id: randomUUID(),
      type: input.type,
      subject: input.subject,
      occurredAt: new Date(),
      metadata: input.metadata ?? {},
    })
  }

  async listAuditEvents() {
    const documents = await AuditEventModel.find().sort({ occurredAt: -1 }).limit(500).lean()
    return documents.map((document: any) => toAuditEvent(document))
  }
}


