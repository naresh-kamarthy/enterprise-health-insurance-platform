import { createHash, randomBytes, randomInt } from 'node:crypto'
import type {
  MemberAddress,
  MemberGender,
  PlatformRole,
  Principal,
  SelfRegisterRoles,
  StaffRole,
} from '@ehim/contracts'
import { env } from '../../config/env.ts'
import { logger } from '../../platform/logger.ts'
import {
  sendEmailVerificationEmail,
  sendPasswordResetEmail,
  sendStaffInviteEmail,
} from '../../platform/mailer.ts'
import { authRepository } from './auth.container.ts'
import { createMfaChallengeToken, createAccessToken, verifyMfaChallengeToken } from './auth.tokens.ts'
import { createMfaSecret, createMfaUri, mfaChallengeTtlSeconds, verifyMfaToken } from './auth.mfa.ts'
import { issueSession, revokeSessionByRefreshToken, rotateSession, type SessionMeta } from './auth.sessions.ts'
import { hashPassword, verifyPassword } from './auth.passwords.ts'
import type { AuditEventType, AuthUser } from './auth.types.ts'

export type IssuedSession = {
  accessToken: string
  refreshToken: string
  expiresIn: number
  principal: Principal
  userId: string
  sessionId: string
}

type LoginResult =
  | { kind: 'invalid_credentials' }
  | { kind: 'mfa_required'; mfaToken: string; expiresIn: number }
  | { kind: 'session'; session: IssuedSession }

type MfaLoginResult =
  | { kind: 'invalid_challenge' }
  | { kind: 'invalid_code' }
  | { kind: 'session'; session: IssuedSession }

type RefreshResult =
  | { kind: 'invalid' }
  | { kind: 'session'; session: IssuedSession }

type MfaConfirmationResult = 'confirmed' | 'not_enrolled' | 'invalid_code'

function toPrincipal(user: AuthUser): Principal {
  return {
    subject: user.id,
    roles: user.roles,
    displayName: user.displayName,
    email: user.email,
    accountStatus: user.status,
    ...(user.profile ? { profile: user.profile } : {}),
  }
}

function audit(
  type: AuditEventType,
  subject: string | null,
  metadata: Record<string, string | number | boolean | null> = {},
) {
  void authRepository.recordAuditEvent({ type, subject, metadata })
  logger.info({ auditEvent: { type, subject, metadata } }, 'auth audit event')
}

async function issueAuthSession(user: AuthUser, meta: SessionMeta = {}): Promise<IssuedSession> {
  const principal = toPrincipal(user)
  const accessToken = await createAccessToken(principal)
  const { refreshToken, session } = await issueSession(authRepository, user, meta)

  return {
    accessToken,
    refreshToken,
    expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
    principal,
    userId: user.id,
    sessionId: session.id,
  }
}

type SelfRegisterResult =
  | { kind: 'email_taken' }
  | { kind: 'session'; session: IssuedSession }

const EMAIL_VERIFICATION_MAX_ATTEMPTS = 5

async function issueEmailVerificationCode(user: AuthUser) {
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
  const codeHash = createHash('sha256').update(code).digest('hex')
  const expiresAt = new Date(Date.now() + env.EMAIL_VERIFICATION_CODE_TTL_SECONDS * 1000)
  await authRepository.createEmailVerificationToken({ userId: user.id, codeHash, expiresAt })

  try {
    await sendEmailVerificationEmail({ to: user.email, displayName: user.displayName, code })
    audit('EMAIL_VERIFICATION_SENT', user.id)
  } catch (error) {
    audit('EMAIL_VERIFICATION_FAILED', user.id, { reason: 'delivery_failed' })
    logger.error({ err: error, userId: user.id }, 'verification email delivery failed')
  }
}

export async function registerSelfService(input: {
  email: string
  password: string
  displayName: string
  dateOfBirth: string
  gender: MemberGender
  phone: string
  address: MemberAddress
  roles?: SelfRegisterRoles | undefined
  sessionMeta?: SessionMeta
}): Promise<SelfRegisterResult> {
  const roles = (input.roles ?? ['POLICYHOLDER']) as PlatformRole[]
  const profile = {
    dateOfBirth: input.dateOfBirth,
    gender: input.gender,
    phone: input.phone,
    address: input.address,
  }

  const existing = await authRepository.findUserByEmail(input.email)
  if (existing && existing.status !== 'REJECTED') return { kind: 'email_taken' }

  // Rejected applicants may re-apply with the same email: the account is
  // reset to PENDING with fresh credentials and must re-verify + pass review.
  const user = existing
    ? await authRepository.reinstateRejectedUser(existing.id, {
        passwordHash: await hashPassword(input.password),
        displayName: input.displayName,
        roles,
        profile,
      })
    : await authRepository.createUser({
        email: input.email,
        passwordHash: await hashPassword(input.password),
        displayName: input.displayName,
        roles,
        status: 'PENDING',
        emailVerified: false,
        profile,
      })

  if (existing) {
    await authRepository.revokeAllUserSessions(existing.id)
    audit('ACCOUNT_REAPPLIED', user.id, {})
  } else {
    audit('USER_REGISTERED', user.id, { roles: roles.join(',') })
  }
  const session = await issueAuthSession(user, input.sessionMeta)
  audit('LOGIN_SUCCESS', user.id, { via: 'self_register' })
  await issueEmailVerificationCode(user)
  return { kind: 'session', session }
}

type ProvisionUserResult =
  | { kind: 'email_taken' }
  | { kind: 'created'; user: AuthUser }

async function createPasswordResetToken(userId: string) {
  const token = randomBytes(32).toString('base64url')
  const tokenHash = createHash('sha256').update(token).digest('hex')
  const expiresAt = new Date(Date.now() + env.PASSWORD_RESET_TOKEN_TTL_SECONDS * 1000)
  await authRepository.createPasswordResetToken({ userId, tokenHash, expiresAt })
  return token
}

export async function provisionUser(input: {
  email: string
  displayName: string
  role: StaffRole
}): Promise<ProvisionUserResult> {
  const existing = await authRepository.findUserByEmail(input.email)
  if (existing) return { kind: 'email_taken' }

  // The account starts INVITED with an unusable random password hash. The
  // staff member activates it by setting their own password through the
  // emailed invite link — no credentials are ever shared by the admin.
  const user = await authRepository.createUser({
    email: input.email,
    passwordHash: await hashPassword(randomBytes(32).toString('base64url')),
    displayName: input.displayName,
    roles: [input.role],
    status: 'INVITED',
    emailVerified: false,
  })

  audit('USER_PROVISIONED', user.id, { roles: input.role })

  const token = await createPasswordResetToken(user.id)
  const inviteUrl = `${env.WEB_ORIGIN}${env.WEB_BASE_PATH}/reset-password?token=${encodeURIComponent(token)}&invite=1`
  try {
    await sendStaffInviteEmail({ to: user.email, displayName: user.displayName, inviteUrl })
    audit('USER_INVITE_SENT', user.id)
  } catch (error) {
    audit('USER_INVITE_SENT', user.id, { delivered: false })
    logger.error({ err: error, userId: user.id }, 'staff invite email delivery failed')
  }

  return { kind: 'created', user }
}

export async function listUserDirectory() {
  const users = await authRepository.listUsers()
  return users.map((user) => ({ id: user.id, displayName: user.displayName }))
}

export async function listProvisionedUsers() {
  const users = await authRepository.listUsers()
  return users.map((user) => ({
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    roles: user.roles,
    mfaEnabled: user.mfaEnabled,
    status: user.status,
    emailVerified: user.emailVerified,
  }))
}

export async function loginWithPassword(email: string, password: string, meta: SessionMeta = {}): Promise<LoginResult> {
  const user = await authRepository.findUserByEmail(email)
  const passwordMatches = user ? await verifyPassword(password, user.passwordHash) : false

  if (!user || !passwordMatches) {
    audit('LOGIN_FAILED', user?.id ?? null, { identifier: email })
    return { kind: 'invalid_credentials' }
  }

  if (user.mfaEnabled) {
    const mfaToken = await createMfaChallengeToken(user.id)
    audit('LOGIN_MFA_REQUIRED', user.id)
    return { kind: 'mfa_required', mfaToken, expiresIn: mfaChallengeTtlSeconds() }
  }

  const session = await issueAuthSession(user, meta)
  audit('LOGIN_SUCCESS', user.id)
  return { kind: 'session', session }
}

export async function verifyMfaLogin(mfaToken: string, code: string, meta: SessionMeta = {}): Promise<MfaLoginResult> {
  const userId = await verifyMfaChallengeToken(mfaToken)
  const user = userId ? await authRepository.findUserById(userId) : undefined

  if (!user?.mfaEnabled || !user.mfaSecret) {
    audit('LOGIN_MFA_FAILED', userId, { reason: 'invalid_challenge' })
    return { kind: 'invalid_challenge' }
  }

  const outcome = await verifyMfaToken(user.mfaSecret, code)
  if (!outcome.valid) {
    audit('LOGIN_MFA_FAILED', user.id, { reason: 'invalid_code', clockOffsetSteps: outcome.delta ?? 'none' })
    return { kind: 'invalid_code' }
  }

  const session = await issueAuthSession(user, meta)
  audit('LOGIN_MFA_SUCCESS', user.id)
  return { kind: 'session', session }
}

export async function refreshSession(refreshToken: string, meta: SessionMeta = {}): Promise<RefreshResult> {
  const rotated = await rotateSession(authRepository, refreshToken, meta)
  if (!rotated) return { kind: 'invalid' }

  const principal = toPrincipal(rotated.user)
  const accessToken = await createAccessToken(principal)
  audit('TOKEN_REFRESHED', rotated.user.id, { sessionId: rotated.session.id })

  return {
    kind: 'session',
    session: {
      accessToken,
      refreshToken: rotated.refreshToken,
      expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
      principal,
      userId: rotated.user.id,
      sessionId: rotated.session.id,
    },
  }
}

export async function logout(refreshToken: string) {
  const session = await revokeSessionByRefreshToken(authRepository, refreshToken)
  audit('LOGOUT', session?.userId ?? null, { sessionId: session?.id ?? null })
}

export async function beginMfaEnrollment(userId: string) {
  const user = await authRepository.findUserById(userId)
  if (!user) return null

  // Return the existing secret instead of rotating it — every enroll call
  // must not invalidate the QR/secret the user already scanned, and re-enroll
  // must never downgrade an already-enabled MFA back to pending.
  if (user.mfaSecret) {
    return { secret: user.mfaSecret, otpauthUrl: createMfaUri(user.email, user.mfaSecret) }
  }

  const secret = createMfaSecret()
  await authRepository.setMfaSecret(user.id, secret)
  audit('MFA_ENROLLMENT_STARTED', user.id)

  return { secret, otpauthUrl: createMfaUri(user.email, secret) }
}

export async function confirmMfaEnrollment(
  userId: string,
  code: string,
): Promise<MfaConfirmationResult> {
  const user = await authRepository.findUserById(userId)
  if (!user?.mfaSecret) return 'not_enrolled'

  const outcome = await verifyMfaToken(user.mfaSecret, code)
  if (!outcome.valid) {
    audit('MFA_ENABLE_FAILED', user.id, { reason: 'invalid_code', clockOffsetSteps: outcome.delta ?? 'none' })
    return 'invalid_code'
  }

  await authRepository.enableMfa(user.id)
  audit('MFA_ENABLED', user.id)
  return 'confirmed'
}

export async function listUserSessions(userId: string, currentTokenHash?: string) {
  const sessions = await authRepository.listSessionsForUser(userId)

  return sessions.map((session) => ({
    id: session.id,
    createdAt: session.createdAt.toISOString(),
    expiresAt: session.expiresAt.toISOString(),
    userAgent: session.userAgent,
    ipAddress: session.ipAddress,
    isCurrent: currentTokenHash !== undefined && session.tokenHash === currentTokenHash,
  }))
}

export async function revokeUserSession(userId: string, sessionId: string) {
  const revoked = await authRepository.revokeSessionIfOwned(sessionId, userId)
  if (!revoked) return false

  audit('SESSION_REVOKED', userId, { sessionId })
  return true
}

export async function requestPasswordReset(email: string) {
  const user = await authRepository.findUserByEmail(email)
  if (!user) {
    audit('PASSWORD_RESET_REQUESTED', null, { identifier: email, delivered: false })
    return
  }

  const token = await createPasswordResetToken(user.id)
  const resetUrl = `${env.WEB_ORIGIN}${env.WEB_BASE_PATH}/reset-password?token=${encodeURIComponent(token)}`
  try {
    await sendPasswordResetEmail({ to: user.email, displayName: user.displayName, resetUrl })
    audit('PASSWORD_RESET_REQUESTED', user.id, { delivered: true })
  } catch (error) {
    audit('PASSWORD_RESET_FAILED', user.id, { reason: 'delivery_failed' })
    logger.error({ err: error, userId: user.id }, 'password reset email delivery failed')
  }
}

type ResetPasswordResult = 'ok' | 'invalid_token'

export async function resetPassword(token: string, password: string): Promise<ResetPasswordResult> {
  const tokenHash = createHash('sha256').update(token).digest('hex')
  const record = await authRepository.findActivePasswordResetToken(tokenHash)

  if (!record) {
    audit('PASSWORD_RESET_FAILED', null, { reason: 'invalid_or_expired_token' })
    return 'invalid_token'
  }

  await authRepository.updateUserPassword(record.userId, await hashPassword(password))
  await authRepository.consumePasswordResetToken(record.id)
  await authRepository.revokeAllUserSessions(record.userId)

  // Accepting an invite link proves email ownership and activates the account.
  const user = await authRepository.findUserById(record.userId)
  if (user?.status === 'INVITED') {
    await authRepository.markEmailVerified(record.userId)
    await authRepository.setUserStatus(record.userId, 'ACTIVE')
    audit('ACCOUNT_ACTIVATED', record.userId)
  }

  audit('PASSWORD_RESET_COMPLETED', record.userId)
  return 'ok'
}

export async function getMe(principal: Principal) {
  const user = await authRepository.findUserById(principal.subject)

  return {
    ...principal,
    jurisdiction: 'IN' as const,
    mfaEnabled: user?.mfaEnabled ?? false,
    accountStatus: user?.status ?? principal.accountStatus ?? 'ACTIVE',
    emailVerified: user?.emailVerified ?? true,
  }
}

type EmailVerificationResult = 'verified' | 'invalid_code' | 'already_verified' | 'not_found'

type ResendVerificationResult = 'sent' | 'already_verified' | 'not_found'

export async function resendEmailVerification(userId: string): Promise<ResendVerificationResult> {
  const user = await authRepository.findUserById(userId)
  if (!user) return 'not_found'
  if (user.emailVerified) return 'already_verified'

  await issueEmailVerificationCode(user)
  return 'sent'
}

export async function verifyEmailCode(userId: string, code: string): Promise<EmailVerificationResult> {
  const user = await authRepository.findUserById(userId)
  if (!user) return 'not_found'
  if (user.emailVerified) return 'already_verified'

  const token = await authRepository.findActiveEmailVerificationToken(userId)
  if (!token || token.attempts >= EMAIL_VERIFICATION_MAX_ATTEMPTS) {
    audit('EMAIL_VERIFICATION_FAILED', userId, { reason: token ? 'too_many_attempts' : 'no_active_code' })
    return 'invalid_code'
  }

  const codeHash = createHash('sha256').update(code).digest('hex')
  if (codeHash !== token.codeHash) {
    await authRepository.incrementEmailVerificationAttempts(token.id)
    audit('EMAIL_VERIFICATION_FAILED', userId, { reason: 'invalid_code' })
    return 'invalid_code'
  }

  await authRepository.consumeEmailVerificationToken(token.id)
  await authRepository.markEmailVerified(userId)
  audit('EMAIL_VERIFIED', userId)
  return 'verified'
}

type AccountDecisionResult =
  | 'approved'
  | 'rejected'
  | 'not_found'
  | 'not_pending'
  | 'email_unverified'

export async function approveUserAccount(userId: string): Promise<AccountDecisionResult> {
  const user = await authRepository.findUserById(userId)
  if (!user) return 'not_found'
  if (user.status !== 'PENDING') return 'not_pending'
  if (!user.emailVerified) return 'email_unverified'

  await authRepository.setUserStatus(userId, 'ACTIVE')
  audit('ACCOUNT_APPROVED', userId)
  return 'approved'
}

export async function rejectUserAccount(userId: string, reason?: string): Promise<AccountDecisionResult> {
  const user = await authRepository.findUserById(userId)
  if (!user) return 'not_found'
  if (user.status !== 'PENDING') return 'not_pending'

  await authRepository.setUserStatus(userId, 'REJECTED')
  audit('ACCOUNT_REJECTED', userId, { reason: reason ?? null })
  return 'rejected'
}
