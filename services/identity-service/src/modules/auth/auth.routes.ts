import { Router, type Request, type Response } from 'express'
import {
  authSessionsResponseSchema,
  loginRequestSchema,
  loginResponseSchema,
  meResponseSchema,
  mfaEnrollmentResponseSchema,
  mfaLoginVerifyRequestSchema,
  mfaStatusResponseSchema,
  mfaVerifyRequestSchema,
  passwordResetResponseSchema,
  resetPasswordRequestSchema,
  forgotPasswordRequestSchema,
  selfRegisterRequestSchema,
  staffRoles,
  tokenResponseSchema,
  userDirectoryResponseSchema,
  verifyEmailRequestSchema,
} from '@ehim/contracts'
import { env } from '../../config/env.ts'
import { hashRefreshToken, sessionCookieOptions } from './auth.sessions.ts'
import { authRateLimit, loginRateLimit, passwordResetRateLimit } from './auth.rateLimit.ts'
import { requireAuth, requireRole } from './auth.middleware.ts'
import {
  beginMfaEnrollment,
  confirmMfaEnrollment,
  getMe,
  listUserDirectory,
  listUserSessions,
  loginWithPassword,
  registerSelfService,
  requestPasswordReset,
  resetPassword,
  logout,
  refreshSession,
  revokeUserSession,
  resendEmailVerification,
  verifyEmailCode,
  verifyMfaLogin,
  type IssuedSession,
} from './auth.service.ts'
import type { AuthenticatedRequest } from './auth.types.ts'

export const authRouter = Router()

function setRefreshCookie(response: Response, refreshToken: string) {
  response.cookie(env.AUTH_COOKIE_NAME, refreshToken, sessionCookieOptions(env.REFRESH_TOKEN_TTL_SECONDS))
}

function clearRefreshCookie(response: Response) {
  response.clearCookie(env.AUTH_COOKIE_NAME, {
    path: '/api/v1/auth',
    secure: env.AUTH_COOKIE_SECURE,
    sameSite: 'strict',
  })
}

function sendSession(response: Response, session: IssuedSession) {
  setRefreshCookie(response, session.refreshToken)
  response.status(200).json(tokenResponseSchema.parse({
    accessToken: session.accessToken,
    tokenType: 'Bearer',
    expiresIn: session.expiresIn,
    principal: session.principal,
  }))
}

function sessionMeta(request: Request) {
  return {
    userAgent: request.get('user-agent') ?? null,
    ipAddress: request.ip ?? null,
  }
}

function authenticationRequired(response: Response) {
  response.status(401).json({ error: { code: 'AUTHENTICATION_REQUIRED', message: 'Authentication is required' } })
}

authRouter.post('/register', authRateLimit, async (request, response) => {
  const parsed = selfRegisterRequestSchema.safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid registration request' } })
    return
  }

  const result = await registerSelfService({ ...parsed.data, sessionMeta: sessionMeta(request) })

  if (result.kind === 'email_taken') {
    response.status(409).json({ error: { code: 'EMAIL_TAKEN', message: 'An account with this email already exists' } })
    return
  }

  sendSession(response, result.session)
})

authRouter.post('/login', loginRateLimit, async (request, response) => {
  const parsed = loginRequestSchema.safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid login request' } })
    return
  }

  const result = await loginWithPassword(parsed.data.email, parsed.data.password, sessionMeta(request))

  if (result.kind === 'invalid_credentials') {
    response.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } })
    return
  }

  if (result.kind === 'mfa_required') {
    response.status(200).json(loginResponseSchema.parse({
      mfaRequired: true,
      mfaToken: result.mfaToken,
      expiresIn: result.expiresIn,
    }))
    return
  }

  sendSession(response, result.session)
})

authRouter.post('/mfa/verify-login', loginRateLimit, async (request, response) => {
  const parsed = mfaLoginVerifyRequestSchema.safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid MFA verification request' } })
    return
  }

  const result = await verifyMfaLogin(parsed.data.mfaToken, parsed.data.code, sessionMeta(request))

  if (result.kind === 'invalid_challenge') {
    response.status(401).json({ error: { code: 'INVALID_MFA_CHALLENGE', message: 'MFA challenge is invalid or expired' } })
    return
  }

  if (result.kind === 'invalid_code') {
    response.status(401).json({ error: { code: 'INVALID_MFA_CODE', message: 'MFA code is invalid' } })
    return
  }

  sendSession(response, result.session)
})

authRouter.post('/forgot-password', passwordResetRateLimit, async (request, response) => {
  const parsed = forgotPasswordRequestSchema.safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid password reset request' } })
    return
  }

  await requestPasswordReset(parsed.data.email)

  response.status(200).json(passwordResetResponseSchema.parse({
    message: 'If an account exists for this email, a password reset link has been sent.',
  }))
})

authRouter.post('/reset-password', passwordResetRateLimit, async (request, response) => {
  const parsed = resetPasswordRequestSchema.safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid password reset request' } })
    return
  }

  const result = await resetPassword(parsed.data.token, parsed.data.password)
  if (result === 'invalid_token') {
    response.status(400).json({
      error: { code: 'INVALID_RESET_TOKEN', message: 'Reset link is invalid or has expired' },
    })
    return
  }

  response.status(200).json(passwordResetResponseSchema.parse({
    message: 'Password updated. You can now sign in with your new password.',
  }))
})

authRouter.post('/refresh', authRateLimit, async (request, response) => {
  const refreshToken = request.cookies?.[env.AUTH_COOKIE_NAME]
  if (typeof refreshToken !== 'string' || refreshToken.length === 0) {
    response.status(401).json({ error: { code: 'REFRESH_TOKEN_MISSING', message: 'Refresh token cookie is missing' } })
    return
  }

  const result = await refreshSession(refreshToken, sessionMeta(request))
  if (result.kind === 'invalid') {
    clearRefreshCookie(response)
    response.status(401).json({ error: { code: 'INVALID_REFRESH_TOKEN', message: 'Refresh token is invalid, expired, or reused' } })
    return
  }

  sendSession(response, result.session)
})

authRouter.post('/logout', authRateLimit, async (request, response) => {
  const refreshToken = request.cookies?.[env.AUTH_COOKIE_NAME]
  if (typeof refreshToken === 'string' && refreshToken.length > 0) {
    await logout(refreshToken)
  }

  clearRefreshCookie(response)
  response.status(204).send()
})

authRouter.post('/mfa/enroll', requireAuth, authRateLimit, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const enrollment = await beginMfaEnrollment(request.principal.subject)
  if (!enrollment) {
    authenticationRequired(response)
    return
  }

  response.status(200).json(mfaEnrollmentResponseSchema.parse(enrollment))
})

authRouter.post('/mfa/verify', requireAuth, authRateLimit, async (request: AuthenticatedRequest, response) => {
  const parsed = mfaVerifyRequestSchema.safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid MFA code' } })
    return
  }

  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const result = await confirmMfaEnrollment(request.principal.subject, parsed.data.code)

  if (result === 'not_enrolled') {
    response.status(400).json({ error: { code: 'MFA_NOT_ENROLLED', message: 'MFA enrollment has not been started' } })
    return
  }

  if (result === 'invalid_code') {
    response.status(401).json({ error: { code: 'INVALID_MFA_CODE', message: 'MFA code is invalid' } })
    return
  }

  response.status(200).json(mfaStatusResponseSchema.parse({ mfaEnabled: true }))
})

authRouter.get('/sessions', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const refreshToken = request.cookies?.[env.AUTH_COOKIE_NAME]
  const currentTokenHash =
    typeof refreshToken === 'string' && refreshToken.length > 0
      ? hashRefreshToken(refreshToken)
      : undefined
  const sessions = await listUserSessions(request.principal.subject, currentTokenHash)
  response.status(200).json(authSessionsResponseSchema.parse({ sessions }))
})

authRouter.delete(
  '/sessions/:sessionId',
  requireAuth,
  authRateLimit,
  async (request: AuthenticatedRequest, response) => {
    if (!request.principal) {
      authenticationRequired(response)
      return
    }

    const { sessionId } = request.params as { sessionId: string }
    const revoked = await revokeUserSession(request.principal.subject, sessionId)
    if (!revoked) {
      response.status(404).json({ error: { code: 'NOT_FOUND', message: 'Session not found' } })
      return
    }

    response.status(204).send()
  },
)

authRouter.post('/email/verify', requireAuth, authRateLimit, async (request: AuthenticatedRequest, response) => {
  const parsed = verifyEmailRequestSchema.safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid verification code' } })
    return
  }

  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const result = await verifyEmailCode(request.principal.subject, parsed.data.code)

  if (result === 'not_found') {
    authenticationRequired(response)
    return
  }

  if (result === 'invalid_code') {
    response.status(401).json({ error: { code: 'INVALID_VERIFICATION_CODE', message: 'Verification code is invalid or expired' } })
    return
  }

  response.status(200).json({ verified: true })
})

authRouter.post('/email/verification/resend', requireAuth, authRateLimit, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const result = await resendEmailVerification(request.principal.subject)

  if (result === 'not_found') {
    authenticationRequired(response)
    return
  }

  response.status(200).json({
    message: result === 'already_verified'
      ? 'Your email address is already verified.'
      : 'If your email is not yet verified, a new verification code has been sent.',
  })
})

authRouter.get('/me', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const me = await getMe(request.principal)
  response.status(200).json(meResponseSchema.parse(me))
})

authRouter.get(
  '/directory',
  requireAuth,
  requireRole(...staffRoles),
  async (_request, response) => {
    const users = await listUserDirectory()
    response.status(200).json(userDirectoryResponseSchema.parse({ users }))
  },
)
