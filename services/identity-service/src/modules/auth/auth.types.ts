import type { Request } from 'express'
import type { AccountStatus, PlatformRole, Principal, PrincipalProfile } from '@ehim/contracts'

export type AuthUser = {
  id: string
  email: string
  passwordHash: string
  displayName: string
  roles: PlatformRole[]
  mfaEnabled: boolean
  mfaSecret: string | null
  status: AccountStatus
  emailVerified: boolean
  profile: PrincipalProfile | null
}

export type RefreshSession = {
  id: string
  userId: string
  tokenHash: string
  expiresAt: Date
  revokedAt: Date | null
  replacedBySessionId: string | null
  createdAt: Date
  userAgent: string | null
  ipAddress: string | null
}

export type PasswordResetToken = {
  id: string
  userId: string
  tokenHash: string
  expiresAt: Date
  usedAt: Date | null
  createdAt: Date
}

export type EmailVerificationToken = {
  id: string
  userId: string
  codeHash: string
  expiresAt: Date
  usedAt: Date | null
  attempts: number
  createdAt: Date
}

export type AuditEventType =
  | 'LOGIN_SUCCESS'
  | 'LOGIN_FAILED'
  | 'LOGIN_MFA_REQUIRED'
  | 'LOGIN_MFA_SUCCESS'
  | 'LOGIN_MFA_FAILED'
  | 'TOKEN_REFRESHED'
  | 'REFRESH_REUSE_DETECTED'
  | 'LOGOUT'
  | 'MFA_ENROLLMENT_STARTED'
  | 'MFA_ENABLED'
  | 'MFA_ENABLE_FAILED'
  | 'ACCESS_DENIED'
  | 'SESSION_REVOKED'
  | 'USER_REGISTERED'
  | 'USER_PROVISIONED'
  | 'USER_INVITE_SENT'
  | 'ACCOUNT_ACTIVATED'
  | 'EMAIL_VERIFICATION_SENT'
  | 'EMAIL_VERIFIED'
  | 'EMAIL_VERIFICATION_FAILED'
  | 'ACCOUNT_APPROVED'
  | 'ACCOUNT_REJECTED'
  | 'ACCOUNT_REAPPLIED'
  | 'PASSWORD_RESET_REQUESTED'
  | 'PASSWORD_RESET_COMPLETED'
  | 'PASSWORD_RESET_FAILED'

export type AuditEvent = {
  id: string
  type: AuditEventType
  subject: string | null
  occurredAt: string
  metadata: Record<string, string | number | boolean | null>
}

export type AuthenticatedRequest = Request & {
  principal?: Principal
}
