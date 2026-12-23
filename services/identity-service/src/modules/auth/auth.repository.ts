import type { AccountStatus, PlatformRole, PrincipalProfile } from '@ehim/contracts'
import type {
  AuditEvent,
  AuditEventType,
  AuthUser,
  EmailVerificationToken,
  PasswordResetToken,
  RefreshSession,
} from './auth.types.ts'

export type CreateSessionInput = {
  userId: string
  tokenHash: string
  expiresAt: Date
  userAgent?: string | null
  ipAddress?: string | null
}

export type CreateUserInput = {
  email: string
  passwordHash: string
  displayName: string
  roles: PlatformRole[]
  status?: AccountStatus
  emailVerified?: boolean
  profile?: PrincipalProfile | null
}

export type CreateEmailVerificationTokenInput = {
  userId: string
  codeHash: string
  expiresAt: Date
}

export type CreatePasswordResetTokenInput = {
  userId: string
  tokenHash: string
  expiresAt: Date
}

export type ReinstateRejectedUserInput = {
  passwordHash: string
  displayName: string
  roles: PlatformRole[]
  profile: PrincipalProfile
}

export interface AuthRepository {
  createUser(input: CreateUserInput): Promise<AuthUser>
  reinstateRejectedUser(userId: string, input: ReinstateRejectedUserInput): Promise<AuthUser>
  listUsers(): Promise<AuthUser[]>
  findUserByEmail(email: string): Promise<AuthUser | undefined>
  findUserById(id: string): Promise<AuthUser | undefined>
  setMfaSecret(userId: string, secret: string): Promise<void>
  enableMfa(userId: string): Promise<void>
  createSession(input: CreateSessionInput): Promise<RefreshSession>
  findSessionByTokenHash(tokenHash: string): Promise<RefreshSession | undefined>
  revokeSession(sessionId: string): Promise<void>
  revokeSessionIfOwned(sessionId: string, userId: string): Promise<boolean>
  listSessionsForUser(userId: string): Promise<RefreshSession[]>
  revokeAllUserSessions(userId: string): Promise<void>
  createPasswordResetToken(input: CreatePasswordResetTokenInput): Promise<PasswordResetToken>
  findActivePasswordResetToken(tokenHash: string): Promise<PasswordResetToken | undefined>
  consumePasswordResetToken(id: string): Promise<void>
  updateUserPassword(userId: string, passwordHash: string): Promise<void>
  createEmailVerificationToken(input: CreateEmailVerificationTokenInput): Promise<EmailVerificationToken>
  findActiveEmailVerificationToken(userId: string): Promise<EmailVerificationToken | undefined>
  consumeEmailVerificationToken(id: string): Promise<void>
  incrementEmailVerificationAttempts(id: string): Promise<void>
  markEmailVerified(userId: string): Promise<void>
  setUserStatus(userId: string, status: AccountStatus): Promise<void>
  recordAuditEvent(input: {
    type: AuditEventType
    subject: string | null
    metadata?: AuditEvent['metadata']
  }): Promise<void>
  listAuditEvents(): Promise<AuditEvent[]>
}
