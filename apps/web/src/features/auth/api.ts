import {
  authSessionsResponseSchema,
  forgotPasswordRequestSchema,
  loginRequestSchema,
  loginResponseSchema,
  selfRegisterRequestSchema,
  meResponseSchema,
  mfaEnrollmentResponseSchema,
  mfaStatusResponseSchema,
  mfaLoginVerifyRequestSchema,
  mfaVerifyRequestSchema,
  passwordResetResponseSchema,
  resetPasswordRequestSchema,
  tokenResponseSchema,
  userDirectoryResponseSchema,
  verifyEmailRequestSchema,
  type AuthSession,
  type UserDirectoryEntry,
  type LoginResponse,
  type MeResponse,
  type SelfRegisterRequest,
  type MfaEnrollmentResponse,
  type MfaStatusResponse,
  type TokenResponse,
} from '@ehim/contracts'
import { fetchAuthorizedJson } from '@/shared/lib/http'

async function parseJson(response: Response) {
  return (await response.json()) as unknown
}

export async function login(email: string, password: string): Promise<LoginResponse> {
  const parsedRequest = loginRequestSchema.parse({ email, password })
  const response = await fetch('/api/v1/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(parsedRequest),
  })

  const body = await parseJson(response)
  if (!response.ok) {
    throw new Error('Login failed. Check your credentials and try again.')
  }

  return loginResponseSchema.parse(body)
}

export async function register(input: SelfRegisterRequest): Promise<TokenResponse> {
  const parsedRequest = selfRegisterRequestSchema.parse(input)
  const response = await fetch('/api/v1/auth/register', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(parsedRequest),
  })

  const body = await parseJson(response)
  if (!response.ok) {
    const code =
      typeof body === 'object' && body !== null && 'error' in body
        ? (body as { error?: { code?: string } }).error?.code
        : undefined
    if (code === 'EMAIL_TAKEN') {
      throw new Error('An account with this email already exists.')
    }
    throw new Error('Registration failed. Check your details and try again.')
  }

  return tokenResponseSchema.parse(body)
}

export async function verifyMfaLogin(mfaToken: string, code: string): Promise<TokenResponse> {
  const response = await fetch('/api/v1/auth/mfa/verify-login', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(mfaLoginVerifyRequestSchema.parse({ mfaToken, code })),
  })

  const body = await parseJson(response)
  if (!response.ok) {
    throw new Error('MFA verification failed. Check the code and try again.')
  }

  return tokenResponseSchema.parse(body)
}

export async function requestPasswordReset(email: string): Promise<void> {
  const parsedRequest = forgotPasswordRequestSchema.parse({ email })
  const response = await fetch('/api/v1/auth/forgot-password', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(parsedRequest),
  })

  if (!response.ok) {
    throw new Error('Unable to request a password reset. Please try again.')
  }

  passwordResetResponseSchema.parse(await parseJson(response))
}

export async function resetPassword(token: string, password: string): Promise<void> {
  const parsedRequest = resetPasswordRequestSchema.parse({ token, password })
  const response = await fetch('/api/v1/auth/reset-password', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(parsedRequest),
  })

  const body = await parseJson(response)
  if (!response.ok) {
    const code =
      typeof body === 'object' && body !== null && 'error' in body
        ? (body as { error?: { code?: string } }).error?.code
        : undefined
    if (code === 'INVALID_RESET_TOKEN') {
      throw new Error('This reset link is invalid or has expired. Request a new one.')
    }
    throw new Error('Unable to reset your password. Please try again.')
  }

  passwordResetResponseSchema.parse(body)
}

export async function refreshSession(): Promise<TokenResponse | null> {
  const response = await fetch('/api/v1/auth/refresh', {
    method: 'POST',
    credentials: 'include',
    headers: { Accept: 'application/json' },
  })

  if (response.status === 401) {
    return null
  }

  const body = await parseJson(response)
  if (!response.ok) {
    throw new Error('Session refresh failed')
  }

  return tokenResponseSchema.parse(body)
}

export async function logout(): Promise<void> {
  await fetch('/api/v1/auth/logout', {
    method: 'POST',
    credentials: 'include',
  })
}

export async function verifyEmail(code: string): Promise<void> {
  const parsed = verifyEmailRequestSchema.parse({ code })
  const body = await fetchAuthorizedJson('/api/v1/auth/email/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(parsed),
  })
  if (typeof body === 'object' && body !== null && 'verified' in body) return
  throw new Error('Email verification failed')
}

export async function resendEmailVerification(): Promise<void> {
  await fetchAuthorizedJson('/api/v1/auth/email/verification/resend', { method: 'POST' })
}

export async function fetchMe(): Promise<MeResponse> {
  const body = await fetchAuthorizedJson('/api/v1/auth/me')
  return meResponseSchema.parse(body)
}

export async function fetchUserDirectory(): Promise<UserDirectoryEntry[]> {
  const body = await fetchAuthorizedJson('/api/v1/auth/directory')
  return userDirectoryResponseSchema.parse(body).users
}

export async function beginMfaEnrollment(): Promise<MfaEnrollmentResponse> {
  const body = await fetchAuthorizedJson('/api/v1/auth/mfa/enroll', { method: 'POST' })
  return mfaEnrollmentResponseSchema.parse(body)
}

export async function confirmMfaEnrollment(code: string): Promise<MfaStatusResponse> {
  const parsed = mfaVerifyRequestSchema.parse({ code })
  const body = await fetchAuthorizedJson('/api/v1/auth/mfa/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(parsed),
  })
  return mfaStatusResponseSchema.parse(body)
}

export async function fetchAuthSessions(): Promise<AuthSession[]> {
  const body = await fetchAuthorizedJson('/api/v1/auth/sessions')
  return authSessionsResponseSchema.parse(body).sessions
}

export async function revokeAuthSession(sessionId: string): Promise<void> {
  await fetchAuthorizedJson(`/api/v1/auth/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
  })
}
