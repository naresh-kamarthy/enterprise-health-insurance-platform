import { afterEach, describe, expect, it, vi } from 'vitest'
import { lastCall, stubJsonFetch } from '@/test/fetchStub'
import {
  beginMfaEnrollment,
  confirmMfaEnrollment,
  fetchAuthSessions,
  fetchMe,
  fetchUserDirectory,
  login,
  logout,
  register,
  requestPasswordReset,
  resendEmailVerification,
  resetPassword,
  revokeAuthSession,
  verifyEmail,
  verifyMfaLogin,
  refreshSession,
} from './api'

vi.mock('@ehim/contracts', () => import('@/test/contractsMock'))

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('auth api', () => {
  it('login posts credentials and returns the parsed response', async () => {
    const fetchMock = stubJsonFetch({ accessToken: 'tok', principal: { subject: 'u' } })
    const result = await login('a@b.co', 'secret123')
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe('/api/v1/auth/login')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toEqual({ email: 'a@b.co', password: 'secret123' })
    expect(result).toEqual({ accessToken: 'tok', principal: { subject: 'u' } })
  })

  it('login throws a generic error on failure', async () => {
    stubJsonFetch({ error: { code: 'INVALID_CREDENTIALS' } }, { ok: false, status: 401 })
    await expect(login('a@b.co', 'wrong')).rejects.toThrow('Login failed')
  })

  it('register returns tokens and maps EMAIL_TAKEN to a friendly error', async () => {
    stubJsonFetch({ accessToken: 'tok' })
    await register({ email: 'a@b.co' } as never)
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/auth/register')

    stubJsonFetch({ error: { code: 'EMAIL_TAKEN' } }, { ok: false, status: 409 })
    await expect(register({ email: 'a@b.co' } as never)).rejects.toThrow(
      'An account with this email already exists.',
    )

    stubJsonFetch({ error: { code: 'OTHER' } }, { ok: false, status: 400 })
    await expect(register({ email: 'a@b.co' } as never)).rejects.toThrow(
      'Registration failed',
    )

    stubJsonFetch({ unrelated: true }, { ok: false, status: 400 })
    await expect(register({ email: 'a@b.co' } as never)).rejects.toThrow(
      'Registration failed',
    )
  })

  it('verifyMfaLogin posts mfaToken and code', async () => {
    const fetchMock = stubJsonFetch({ accessToken: 'tok' })
    await verifyMfaLogin('mfa_tok', '123456')
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe('/api/v1/auth/mfa/verify-login')
    expect(JSON.parse(init.body as string)).toEqual({ mfaToken: 'mfa_tok', code: '123456' })

    stubJsonFetch({}, { ok: false, status: 400 })
    await expect(verifyMfaLogin('mfa_tok', '000000')).rejects.toThrow('MFA verification failed')
  })

  it('requestPasswordReset posts email and throws on failure', async () => {
    stubJsonFetch({ ok: true })
    await requestPasswordReset('a@b.co')
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/auth/forgot-password')

    stubJsonFetch({}, { ok: false, status: 500 })
    await expect(requestPasswordReset('a@b.co')).rejects.toThrow('Unable to request')
  })

  it('resetPassword maps INVALID_RESET_TOKEN and generic failures', async () => {
    stubJsonFetch({ ok: true })
    await resetPassword('tok', 'NewPass123!')
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/auth/reset-password')

    stubJsonFetch({ error: { code: 'INVALID_RESET_TOKEN' } }, { ok: false, status: 400 })
    await expect(resetPassword('tok', 'NewPass123!')).rejects.toThrow('invalid or has expired')

    stubJsonFetch({ error: { code: 'OTHER' } }, { ok: false, status: 500 })
    await expect(resetPassword('tok', 'NewPass123!')).rejects.toThrow('Unable to reset')

    stubJsonFetch({ unrelated: true }, { ok: false, status: 500 })
    await expect(resetPassword('tok', 'NewPass123!')).rejects.toThrow('Unable to reset')
  })

  it('refreshSession returns null on 401, tokens on success, throws otherwise', async () => {
    stubJsonFetch({}, { ok: false, status: 401 })
    expect(await refreshSession()).toBeNull()

    stubJsonFetch({ accessToken: 'tok' })
    expect(await refreshSession()).toEqual({ accessToken: 'tok' })
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/auth/refresh')

    stubJsonFetch({}, { ok: false, status: 500 })
    await expect(refreshSession()).rejects.toThrow('Session refresh failed')
  })

  it('logout posts to the logout endpoint', async () => {
    const fetchMock = stubJsonFetch({}, { text: '' })
    await logout()
    expect(lastCall(fetchMock).url).toBe('/api/v1/auth/logout')
    expect(lastCall(fetchMock).init.method).toBe('POST')
  })

  it('verifyEmail posts the code and accepts a verified body', async () => {
    const fetchMock = stubJsonFetch({ verified: true })
    await verifyEmail('123456')
    expect(lastCall(fetchMock).url).toBe('/api/v1/auth/email/verify')
    expect(JSON.parse(lastCall(fetchMock).init.body as string)).toEqual({ code: '123456' })

    stubJsonFetch({ other: true })
    await expect(verifyEmail('123456')).rejects.toThrow('Email verification failed')
  })

  it('resendEmailVerification posts to the resend endpoint', async () => {
    const fetchMock = stubJsonFetch({})
    await resendEmailVerification()
    expect(lastCall(fetchMock).url).toBe('/api/v1/auth/email/verification/resend')
  })

  it('fetchMe, fetchUserDirectory, sessions and MFA helpers hit auth routes', async () => {
    stubJsonFetch({ principal: { subject: 'u' } })
    await fetchMe()
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/auth/me')

    stubJsonFetch({ users: [{ id: 'u1' }] })
    expect(await fetchUserDirectory()).toEqual([{ id: 'u1' }])
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/auth/directory')

    stubJsonFetch({ sessions: [{ id: 's1' }] })
    expect(await fetchAuthSessions()).toEqual([{ id: 's1' }])
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/auth/sessions')

    stubJsonFetch({ secret: 'ABC' })
    await beginMfaEnrollment()
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/auth/mfa/enroll')

    stubJsonFetch({ enabled: true })
    await confirmMfaEnrollment('123456')
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/auth/mfa/verify')

    const fetchMock = stubJsonFetch({})
    await revokeAuthSession('sess/1')
    expect(lastCall(fetchMock).url).toBe('/api/v1/auth/sessions/sess%2F1')
    expect(lastCall(fetchMock).init.method).toBe('DELETE')
  })
})
