import { generate } from 'otplib'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { app } from '../../app.ts'
import { getTestUserId, testPassword } from '../../test/fixtures.ts'
import { authRepository } from './index.ts'

function refreshCookieFrom(response: request.Response) {
  const setCookie = response.headers['set-cookie']
  const cookie = Array.isArray(setCookie)
    ? setCookie.find((value) => value.startsWith('ehim_refresh='))
    : setCookie

  return cookie ? cookie.split(';')[0] : null
}

async function login(email: string) {
  return request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: testPassword })
}

describe('refresh token rotation', () => {
  it('rotates refresh tokens and revokes the family after reuse', async () => {
    const loginResponse = await login('provider@example.com')
    expect(loginResponse.status).toBe(200)

    const firstCookie = refreshCookieFrom(loginResponse)
    expect(firstCookie).toBeTruthy()

    const refreshResponse = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', firstCookie!)

    expect(refreshResponse.status).toBe(200)
    expect(refreshResponse.body.accessToken).toBeTruthy()

    const secondCookie = refreshCookieFrom(refreshResponse)
    expect(secondCookie).toBeTruthy()
    expect(secondCookie).not.toBe(firstCookie)

    const reuseResponse = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', firstCookie!)

    expect(reuseResponse.status).toBe(401)
    expect(reuseResponse.body.error.code).toBe('INVALID_REFRESH_TOKEN')

    const revokedResponse = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', secondCookie!)

    expect(revokedResponse.status).toBe(401)

    const auditEvents = await authRepository.listAuditEvents()
    expect(auditEvents.some((event) => event.type === 'REFRESH_REUSE_DETECTED')).toBe(true)
  })

  it('revokes the session on logout', async () => {
    const loginResponse = await login('admin@example.com')
    const cookie = refreshCookieFrom(loginResponse)
    expect(cookie).toBeTruthy()

    const logoutResponse = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', cookie!)

    expect(logoutResponse.status).toBe(204)

    const refreshResponse = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie!)

    expect(refreshResponse.status).toBe(401)
  })
})

describe('session management', () => {
  it('lists sessions and revokes only sessions owned by the caller', async () => {
    const providerLogin = await login('provider@example.com')
    expect(providerLogin.status).toBe(200)
    const providerToken = providerLogin.body.accessToken as string

    const adminLogin = await login('admin@example.com')
    expect(adminLogin.status).toBe(200)
    const adminToken = adminLogin.body.accessToken as string

    const providerSessions = await request(app)
      .get('/api/v1/auth/sessions')
      .set('Authorization', `Bearer ${providerToken}`)

    expect(providerSessions.status).toBe(200)
    expect(providerSessions.body.sessions.length).toBeGreaterThan(0)
    for (const session of providerSessions.body.sessions) {
      expect(session.id).toBeTruthy()
      expect(session.createdAt).toBeTruthy()
      expect(session.expiresAt).toBeTruthy()
    }

    const adminSessions = await request(app)
      .get('/api/v1/auth/sessions')
      .set('Authorization', `Bearer ${adminToken}`)
    const foreignSessionId = adminSessions.body.sessions[0].id as string

    const foreignRevoke = await request(app)
      .delete(`/api/v1/auth/sessions/${foreignSessionId}`)
      .set('Authorization', `Bearer ${providerToken}`)

    expect(foreignRevoke.status).toBe(404)

    for (const session of providerSessions.body.sessions) {
      const revoke = await request(app)
        .delete(`/api/v1/auth/sessions/${session.id}`)
        .set('Authorization', `Bearer ${providerToken}`)
      expect(revoke.status).toBe(204)
    }

    const cookie = refreshCookieFrom(providerLogin)
    const refresh = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie!)

    expect(refresh.status).toBe(401)

    const auditEvents = await authRepository.listAuditEvents()
    expect(auditEvents.some((event) => event.type === 'SESSION_REVOKED' && event.subject === getTestUserId('provider'))).toBe(true)
  })

  it('requires authentication for session listing', async () => {
    const response = await request(app).get('/api/v1/auth/sessions')

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('AUTHENTICATION_REQUIRED')
  })
})

describe('TOTP MFA', () => {
  it('enrolls MFA, challenges login, and issues a session after valid code', async () => {
    const initialLogin = await login('member@example.com')
    expect(initialLogin.status).toBe(200)
    const accessToken = initialLogin.body.accessToken as string

    const enrollResponse = await request(app)
      .post('/api/v1/auth/mfa/enroll')
      .set('Authorization', `Bearer ${accessToken}`)

    expect(enrollResponse.status).toBe(200)
    const secret = enrollResponse.body.secret as string
    expect(secret.length).toBeGreaterThan(16)

    const enableCode = await generate({ secret })
    const enableResponse = await request(app)
      .post('/api/v1/auth/mfa/verify')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ code: enableCode })

    expect(enableResponse.status).toBe(200)
    expect(enableResponse.body.mfaEnabled).toBe(true)

    const mfaLogin = await login('member@example.com')
    expect(mfaLogin.status).toBe(200)
    expect(mfaLogin.body.mfaRequired).toBe(true)
    expect(mfaLogin.body.mfaToken).toBeTruthy()

    const badCodeResponse = await request(app)
      .post('/api/v1/auth/mfa/verify-login')
      .send({ mfaToken: mfaLogin.body.mfaToken, code: '000000' })

    expect(badCodeResponse.status).toBe(401)

    const validCode = await generate({ secret })
    const verifyLogin = await request(app)
      .post('/api/v1/auth/mfa/verify-login')
      .send({ mfaToken: mfaLogin.body.mfaToken, code: validCode })

    expect(verifyLogin.status).toBe(200)
    expect(verifyLogin.body.accessToken).toBeTruthy()
    expect(refreshCookieFrom(verifyLogin)).toBeTruthy()
  })

  it('returns the pending secret on repeated enroll calls instead of rotating it', async () => {
    const loginResponse = await login('provider@example.com')
    expect(loginResponse.status).toBe(200)
    const accessToken = loginResponse.body.accessToken as string

    const firstEnroll = await request(app)
      .post('/api/v1/auth/mfa/enroll')
      .set('Authorization', `Bearer ${accessToken}`)
    expect(firstEnroll.status).toBe(200)

    const secondEnroll = await request(app)
      .post('/api/v1/auth/mfa/enroll')
      .set('Authorization', `Bearer ${accessToken}`)
    expect(secondEnroll.status).toBe(200)
    expect(secondEnroll.body.secret).toBe(firstEnroll.body.secret)
    expect(secondEnroll.body.otpauthUrl).toBe(firstEnroll.body.otpauthUrl)
  })
})
