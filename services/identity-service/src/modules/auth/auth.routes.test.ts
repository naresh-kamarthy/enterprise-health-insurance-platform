import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { app } from '../../app.ts'
import { logger } from '../../platform/logger.ts'
import { getTestUserId, testPassword } from '../../test/fixtures.ts'
import { authRepository } from './index.ts'
import { createAccessToken } from './auth.tokens.ts'

// Without SMTP_URL the mailer logs the reset link and verification code in
// non-production; capture them.
const resetEmails: { to: string; resetUrl: string }[] = []
const inviteEmails: { to: string; inviteUrl: string }[] = []
const verificationCodes: { to: string; code: string }[] = []

beforeAll(() => {
  vi.spyOn(logger, 'warn').mockImplementation(((payload: unknown) => {
    if (!payload || typeof payload !== 'object') return
    if ('resetUrl' in payload && 'to' in payload) {
      resetEmails.push(payload as { to: string; resetUrl: string })
    }
    if ('inviteUrl' in payload && 'to' in payload) {
      inviteEmails.push(payload as { to: string; inviteUrl: string })
    }
    if ('code' in payload && 'to' in payload) {
      verificationCodes.push(payload as { to: string; code: string })
    }
  }) as typeof logger.warn)
})

afterAll(() => {
  vi.restoreAllMocks()
})

async function login(email: string) {
  const response = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: testPassword })

  expect(response.status).toBe(200)
  return response.body.accessToken as string
}

const validRegistration = {
  dateOfBirth: '1990-01-15',
  gender: 'MALE',
  phone: '+919876543210',
  address: {
    line1: '12 MG Road',
    line2: null,
    city: 'Bengaluru',
    state: 'Karnataka',
    postalCode: '560001',
    country: 'IN',
  },
} as const

// /login is rate-limited per IP and earlier tests exhaust the budget, so mint
// the admin token directly instead of going through the login endpoint.
let cachedAdminToken: string | null = null
async function adminToken() {
  cachedAdminToken ??= await createAccessToken({
    subject: getTestUserId('admin'),
    roles: ['PLATFORM_ADMIN'],
    displayName: 'Test Platform Admin',
    accountStatus: 'ACTIVE',
  })
  return cachedAdminToken
}

describe('identity and access', () => {
  it('rejects invalid credentials without exposing user details', async () => {
    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'member@example.com', password: 'wrong-password' })

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('INVALID_CREDENTIALS')
  })

  it('returns a principal for a valid member login', async () => {
    const token = await login('member@example.com')

    const response = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`)

    expect(response.status).toBe(200)
    expect(response.body.subject).toBe(getTestUserId('member'))
    expect(response.body.roles).toContain('POLICYHOLDER')
  })

  it('denies admin-only routes to member users', async () => {
    const token = await login('member@example.com')

    const response = await request(app)
      .get('/api/v1/admin/ping')
      .set('Authorization', `Bearer ${token}`)

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('FORBIDDEN')

    const auditEvents = await authRepository.listAuditEvents()
    expect(auditEvents.some((event) => event.type === 'ACCESS_DENIED' && event.subject === getTestUserId('member'))).toBe(true)
  })

  it('allows admin-only routes to platform admins', async () => {
    const token = await login('admin@example.com')

    const response = await request(app)
      .get('/api/v1/admin/ping')
      .set('Authorization', `Bearer ${token}`)

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ status: 'ok' })
  })

  it('rejects missing access tokens', async () => {
    const response = await request(app).get('/api/v1/auth/me')

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('AUTHENTICATION_REQUIRED')
  })
})

describe('self-service registration', () => {
  it('registers a member and returns a session', async () => {
    const response = await request(app)
      .post('/api/v1/auth/register')
      .send({
        email: 'new-member@example.com',
        password: 'MemberPassword123!',
        displayName: 'New Member',
        roles: ['POLICYHOLDER'],
        ...validRegistration,
      })

    expect(response.status).toBe(200)
    expect(response.body.accessToken).toBeTruthy()
    expect(response.body.principal.roles).toContain('POLICYHOLDER')

    const me = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${response.body.accessToken}`)
    expect(me.status).toBe(200)
    expect(me.body.roles).toEqual(['POLICYHOLDER'])
  })

  it('registers without roles specified defaulting to POLICYHOLDER', async () => {
    const response = await request(app)
      .post('/api/v1/auth/register')
      .send({
        email: 'new-dependent@example.com',
        password: 'DependentPassword123!',
        displayName: 'New Member Two',
        ...validRegistration,
      })

    expect(response.status).toBe(200)
    expect(response.body.principal.roles).toEqual(['POLICYHOLDER'])
  })

  it('rejects staff roles and duplicate emails', async () => {
    const staffRole = await request(app)
      .post('/api/v1/auth/register')
      .send({
        email: 'sneaky-admin@example.com',
        password: 'Whatever123!',
        displayName: 'Sneaky',
        roles: ['PLATFORM_ADMIN'],
        ...validRegistration,
      })
    expect(staffRole.status).toBe(400)

    await request(app)
      .post('/api/v1/auth/register')
      .send({
        email: 'dup-member@example.com',
        password: 'DupPassword123!',
        displayName: 'Dup',
        roles: ['POLICYHOLDER'],
        ...validRegistration,
      })
    const duplicate = await request(app)
      .post('/api/v1/auth/register')
      .send({
        email: 'dup-member@example.com',
        password: 'DupPassword123!',
        displayName: 'Dup',
        roles: ['POLICYHOLDER'],
        ...validRegistration,
      })
    expect(duplicate.status).toBe(409)
    expect(duplicate.body.error.code).toBe('EMAIL_TAKEN')
  })
})

describe('admin user provisioning', () => {
  it('lets platform admins invite staff users who activate via emailed link', async () => {
    const token = await adminToken()

    const created = await request(app)
      .post('/api/v1/admin/users')
      .set('Authorization', `Bearer ${token}`)
      .send({
        email: 'provisioned-underwriter@example.com',
        displayName: 'Provisioned Underwriter',
        role: 'UNDERWRITER',
      })
    expect(created.status).toBe(201)
    expect(created.body.user.roles).toEqual(['UNDERWRITER'])
    expect(created.body.user.status).toBe('INVITED')
    expect(created.body.user.emailVerified).toBe(false)

    // The account cannot sign in until the invite is accepted.
    const earlyLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'provisioned-underwriter@example.com', password: 'Whatever123!' })
    expect(earlyLogin.status).toBe(401)

    // Accept the invite through the emailed set-password link.
    const invite = inviteEmails.find((mail) => mail.to === 'provisioned-underwriter@example.com')
    expect(invite).toBeDefined()
    const inviteToken = new URL(invite!.inviteUrl).searchParams.get('token')
    expect(inviteToken).toBeTruthy()

    const accept = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: inviteToken, password: 'Provisioned123!' })
    expect(accept.status).toBe(200)

    const loginCheck = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'provisioned-underwriter@example.com', password: 'Provisioned123!' })
    expect(loginCheck.status).toBe(200)
    expect(loginCheck.body.principal.accountStatus).toBe('ACTIVE')

    const list = await request(app)
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${token}`)
    expect(list.status).toBe(200)
    const listed = list.body.users.find((u: { email: string }) => u.email === 'provisioned-underwriter@example.com')
    expect(listed.status).toBe('ACTIVE')
    expect(listed.emailVerified).toBe(true)

    const duplicate = await request(app)
      .post('/api/v1/admin/users')
      .set('Authorization', `Bearer ${token}`)
      .send({
        email: 'provisioned-underwriter@example.com',
        displayName: 'Again',
        role: 'AGENT',
      })
    expect(duplicate.status).toBe(409)
  })

  it('rejects policyholder provisioning — customers must self-register', async () => {
    const token = await adminToken()

    const response = await request(app)
      .post('/api/v1/admin/users')
      .set('Authorization', `Bearer ${token}`)
      .send({
        email: 'sneaky-policyholder@example.com',
        displayName: 'Sneaky',
        role: 'POLICYHOLDER',
      })
    expect(response.status).toBe(400)
  })

  it('denies provisioning to non-admin roles', async () => {
    const token = await login('member@example.com')

    const list = await request(app)
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${token}`)
    expect(list.status).toBe(403)

    const create = await request(app)
      .post('/api/v1/admin/users')
      .set('Authorization', `Bearer ${token}`)
      .send({
        email: 'nope@example.com',
        displayName: 'Nope',
        role: 'AGENT',
      })
    expect(create.status).toBe(403)
  })
})

describe('password reset', () => {
  function lastResetToken() {
    const email = resetEmails.at(-1)
    expect(email).toBeDefined()
    return new URL(email!.resetUrl).searchParams.get('token')!
  }

  it('emails a reset link and allows signing in with the new password', async () => {
    resetEmails.length = 0

    const requestResponse = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'member@example.com' })
    expect(requestResponse.status).toBe(200)
    expect(resetEmails).toHaveLength(1)
    expect(resetEmails[0]!.to).toBe('member@example.com')

    const token = lastResetToken()
    const resetResponse = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'NewMemberPassword456!' })
    expect(resetResponse.status).toBe(200)

    const oldLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'member@example.com', password: testPassword })
    expect(oldLogin.status).toBe(401)

    const newLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'member@example.com', password: 'NewMemberPassword456!' })
    expect(newLogin.status).toBe(200)
    expect(newLogin.body.accessToken).toBeTruthy()
  })

  it('returns the same response for unknown emails without sending mail', async () => {
    resetEmails.length = 0

    const response = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'nobody@example.com' })

    expect(response.status).toBe(200)
    expect(resetEmails).toHaveLength(0)
  })

  it('rejects invalid and reused reset tokens', async () => {
    const invalid = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: 'not-a-real-token', password: 'Whatever123!' })
    expect(invalid.status).toBe(400)
    expect(invalid.body.error.code).toBe('INVALID_RESET_TOKEN')

    resetEmails.length = 0
    await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'admin@example.com' })
    const token = lastResetToken()

    const first = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'AdminResetPassword789!' })
    expect(first.status).toBe(200)

    const reused = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'AnotherPassword789!' })
    expect(reused.status).toBe(400)
    expect(reused.body.error.code).toBe('INVALID_RESET_TOKEN')
  })

  it('revokes existing sessions after a password reset', async () => {
    resetEmails.length = 0

    const agent = request.agent(app)
    const loginResponse = await agent
      .post('/api/v1/auth/login')
      .send({ email: 'provider@example.com', password: testPassword })
    expect(loginResponse.status).toBe(200)

    await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'provider@example.com' })
    const token = lastResetToken()

    const resetResponse = await agent
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'ProviderResetPassword321!' })
    expect(resetResponse.status).toBe(200)

    const refreshResponse = await agent.post('/api/v1/auth/refresh')
    expect(refreshResponse.status).toBe(401)
  })
})

describe('account verification and approval', () => {
  it('keeps self-registered policyholders pending until email verification and admin approval', async () => {
    verificationCodes.length = 0

    // Register through an agent so the refresh cookie is retained for later.
    const agent = request.agent(app)
    const registered = await agent
      .post('/api/v1/auth/register')
      .send({
        email: 'pending-member@example.com',
        password: 'PendingPassword123!',
        displayName: 'Pending Member',
        ...validRegistration,
      })
    expect(registered.status).toBe(200)
    expect(registered.body.principal.accountStatus).toBe('PENDING')

    const accessToken = registered.body.accessToken as string

    const me = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
    expect(me.status).toBe(200)
    expect(me.body.accountStatus).toBe('PENDING')
    expect(me.body.emailVerified).toBe(false)

    const admin = await adminToken()
    const users = await request(app)
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${admin}`)
    const pendingUser = users.body.users.find(
      (user: { email: string }) => user.email === 'pending-member@example.com',
    )
    expect(pendingUser.status).toBe('PENDING')
    expect(pendingUser.emailVerified).toBe(false)

    // Approval is blocked while the email is unverified.
    const earlyApprove = await request(app)
      .post(`/api/v1/admin/users/${pendingUser.id}/approve`)
      .set('Authorization', `Bearer ${admin}`)
    expect(earlyApprove.status).toBe(409)
    expect(earlyApprove.body.error.code).toBe('EMAIL_NOT_VERIFIED')

    const wrongCode = await request(app)
      .post('/api/v1/auth/email/verify')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ code: '000000' })
    expect(wrongCode.status).toBe(401)

    const code = verificationCodes.find((entry) => entry.to === 'pending-member@example.com')?.code
    expect(code).toBeTruthy()

    const verified = await request(app)
      .post('/api/v1/auth/email/verify')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ code })
    expect(verified.status).toBe(200)

    const approved = await request(app)
      .post(`/api/v1/admin/users/${pendingUser.id}/approve`)
      .set('Authorization', `Bearer ${admin}`)
    expect(approved.status).toBe(200)

    // The refreshed session carries the ACTIVE status claim.
    const refresh = await agent.post('/api/v1/auth/refresh')
    expect(refresh.status).toBe(200)

    const meAfter = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${refresh.body.accessToken}`)
    expect(meAfter.body.accountStatus).toBe('ACTIVE')
    expect(meAfter.body.emailVerified).toBe(true)
  })

  it('lets admins reject pending accounts', async () => {
    const registered = await request(app)
      .post('/api/v1/auth/register')
      .send({
        email: 'rejected-member@example.com',
        password: 'RejectedPassword123!',
        displayName: 'Rejected Member',
        ...validRegistration,
      })
    expect(registered.status).toBe(200)

    const admin = await adminToken()
    const users = await request(app)
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${admin}`)
    const pendingUser = users.body.users.find(
      (user: { email: string }) => user.email === 'rejected-member@example.com',
    )

    const rejected = await request(app)
      .post(`/api/v1/admin/users/${pendingUser.id}/reject`)
      .set('Authorization', `Bearer ${admin}`)
      .send({ reason: 'Document unclear' })
    expect(rejected.status).toBe(200)
    expect(rejected.body.status).toBe('REJECTED')

    const again = await request(app)
      .post(`/api/v1/admin/users/${pendingUser.id}/approve`)
      .set('Authorization', `Bearer ${admin}`)
    expect(again.status).toBe(409)
  })

  it('lets a rejected policyholder re-apply with the same email', async () => {
    const registered = await request(app)
      .post('/api/v1/auth/register')
      .send({
        email: 'reapply-member@example.com',
        password: 'FirstPassword123!',
        displayName: 'Reapply Member',
        ...validRegistration,
      })
    expect(registered.status).toBe(200)

    const admin = await adminToken()
    const users = await request(app)
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${admin}`)
    const rejectedUser = users.body.users.find(
      (user: { email: string }) => user.email === 'reapply-member@example.com',
    )

    const rejected = await request(app)
      .post(`/api/v1/admin/users/${rejectedUser.id}/reject`)
      .set('Authorization', `Bearer ${admin}`)
    expect(rejected.status).toBe(200)

    // Same email is accepted again: the account resets to PENDING.
    const reapplied = await request(app)
      .post('/api/v1/auth/register')
      .send({
        email: 'reapply-member@example.com',
        password: 'SecondPassword123!',
        displayName: 'Reapply Member Updated',
        ...validRegistration,
      })
    expect(reapplied.status).toBe(200)
    expect(reapplied.body.principal.accountStatus).toBe('PENDING')
    expect(reapplied.body.principal.displayName).toBe('Reapply Member Updated')

    const me = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${reapplied.body.accessToken}`)
    expect(me.body.accountStatus).toBe('PENDING')
    expect(me.body.emailVerified).toBe(false)

    // A fresh verification code was issued for the new application.
    const code = verificationCodes.find((entry) => entry.to === 'reapply-member@example.com')?.code
    expect(code).toBeTruthy()
  })
})
