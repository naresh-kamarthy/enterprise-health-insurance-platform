import request from 'supertest'
import { describe, expect, it } from 'vitest'
import type { Principal } from '@ehim/contracts'
import { app } from '../../app.ts'
import { testAccessToken } from '../../test/tokenHelper.ts'

const testPrincipals: Record<string, Principal> = {
  'member@example.com': { subject: 'usr_member_test', roles: ['POLICYHOLDER'], displayName: 'Test Member' },
  'provider@example.com': { subject: 'usr_provider_test', roles: ['PROVIDER_STAFF'], displayName: 'Test Provider' },
  'admin@example.com': { subject: 'usr_admin_test', roles: ['PLATFORM_ADMIN'], displayName: 'Test Admin' },
}

async function login(email: string) {
  const principal = testPrincipals[email]
  if (!principal) throw new Error(`Unknown test user: ${email}`)
  return testAccessToken(principal)
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` }
}

const providerPayload = {
  name: 'Test General Hospital',
  type: 'HOSPITAL',
  contactEmail: 'contact@testhospital.example.com',
  contactPhone: '+912240001234',
  address: {
    line1: '1 Hospital Road',
    line2: null,
    city: 'Mumbai',
    state: 'Maharashtra',
    postalCode: '400001',
    country: 'IN',
  },
}

describe('provider directory', () => {
  it('rejects unauthenticated access', async () => {
    const response = await request(app).get('/api/v1/providers')

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('AUTHENTICATION_REQUIRED')
  })

  it('denies provider management to policyholder roles', async () => {
    const token = await login('member@example.com')

    const response = await request(app)
      .post('/api/v1/providers')
      .set(auth(token))
      .send(providerPayload)

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('FORBIDDEN')
  })

  it('lets provider staff register an organization in PENDING status', async () => {
    const token = await login('provider@example.com')

    const created = await request(app)
      .post('/api/v1/providers')
      .set(auth(token))
      .send(providerPayload)

    expect(created.status).toBe(201)
    expect(created.body.id).toMatch(/^prv_/)
    expect(created.body.status).toBe('PENDING')
    expect(created.body.name).toBe('Test General Hospital')

    const duplicate = await request(app)
      .post('/api/v1/providers')
      .set(auth(token))
      .send({ ...providerPayload, name: 'Second Org' })

    expect(duplicate.status).toBe(409)
    expect(duplicate.body.error.code).toBe('PROVIDER_ALREADY_EXISTS')
  })

  it('hides PENDING providers from members until admin activates', async () => {
    const memberToken = await login('member@example.com')
    const adminToken = await login('admin@example.com')
    const providerToken = await login('provider@example.com')

    const mine = await request(app).get('/api/v1/providers/me').set(auth(providerToken))
    expect(mine.status).toBe(200)
    expect(mine.body.status).toBe('PENDING')

    const memberListBefore = await request(app).get('/api/v1/providers').set(auth(memberToken))
    expect(memberListBefore.body.providers.some((p: { id: string }) => p.id === mine.body.id)).toBe(false)

    const activate = await request(app)
      .patch(`/api/v1/providers/${mine.body.id}`)
      .set(auth(adminToken))
      .send({ status: 'ACTIVE' })

    expect(activate.status).toBe(200)
    expect(activate.body.status).toBe('ACTIVE')

    const memberListAfter = await request(app).get('/api/v1/providers').set(auth(memberToken))
    expect(memberListAfter.body.providers.some((p: { id: string }) => p.id === mine.body.id)).toBe(true)

    const detail = await request(app)
      .get(`/api/v1/providers/${mine.body.id}`)
      .set(auth(memberToken))

    expect(detail.status).toBe(200)
    expect(detail.body.contactEmail).toBe('contact@testhospital.example.com')
  })

  it('enforces provider ownership on updates', async () => {
    const adminToken = await login('admin@example.com')
    const providerToken = await login('provider@example.com')

    const adminOrg = await request(app)
      .post('/api/v1/providers')
      .set(auth(adminToken))
      .send({ ...providerPayload, name: 'Admin Run Clinic', type: 'CLINIC' })

    expect(adminOrg.status).toBe(201)

    const staffPatchForeign = await request(app)
      .patch(`/api/v1/providers/${adminOrg.body.id}`)
      .set(auth(providerToken))
      .send({ name: 'Hijacked Name' })

    expect(staffPatchForeign.status).toBe(404)

    const staffStatusChange = await request(app)
      .patch(`/api/v1/providers/${adminOrg.body.id}`)
      .set(auth(adminToken))
      .send({ status: 'SUSPENDED' })

    expect(staffStatusChange.status).toBe(200)

    const ownOrg = await request(app).get('/api/v1/providers/me').set(auth(providerToken))
    const staffStatusAttempt = await request(app)
      .patch(`/api/v1/providers/${ownOrg.body.id}`)
      .set(auth(providerToken))
      .send({ status: 'ACTIVE' })

    expect(staffStatusAttempt.status).toBe(403)
    expect(staffStatusAttempt.body.error.code).toBe('FORBIDDEN')

    const staffProfileUpdate = await request(app)
      .patch(`/api/v1/providers/${ownOrg.body.id}`)
      .set(auth(providerToken))
      .send({ contactPhone: '+919999999999' })

    expect(staffProfileUpdate.status).toBe(200)
    expect(staffProfileUpdate.body.contactPhone).toBe('+919999999999')
  })
})
