import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { app } from '../../app.ts'
import { createAccessToken } from '../auth/auth.tokens.ts'
import { getTestUserId } from '../../test/fixtures.ts'

// The admin router is mounted at /api/v1/admin in app.ts. Provisioning,
// approval, and rejection happy paths are covered in auth.routes.test.ts;
// this file covers the endpoints and error branches it does not reach.
async function adminToken() {
  return createAccessToken({
    subject: getTestUserId('admin'),
    roles: ['PLATFORM_ADMIN'],
    displayName: 'Test Platform Admin',
    accountStatus: 'ACTIVE',
  })
}

describe('admin routes', () => {
  it('returns audit events to platform admins', async () => {
    const token = await adminToken()

    const response = await request(app)
      .get('/api/v1/admin/audit-events')
      .set('Authorization', `Bearer ${token}`)

    expect(response.status).toBe(200)
    expect(Array.isArray(response.body.events)).toBe(true)
  })

  it('denies audit events to non-admin roles', async () => {
    const memberToken = await createAccessToken({
      subject: getTestUserId('member'),
      roles: ['POLICYHOLDER'],
      displayName: 'Test Member',
      accountStatus: 'ACTIVE',
    })

    const response = await request(app)
      .get('/api/v1/admin/audit-events')
      .set('Authorization', `Bearer ${memberToken}`)

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('FORBIDDEN')
  })

  it('rejects invalid user provisioning payloads', async () => {
    const token = await adminToken()

    const missingFields = await request(app)
      .post('/api/v1/admin/users')
      .set('Authorization', `Bearer ${token}`)
      .send({ email: 'not-an-email' })
    expect(missingFields.status).toBe(400)
    expect(missingFields.body.error.code).toBe('VALIDATION_ERROR')

    const badRole = await request(app)
      .post('/api/v1/admin/users')
      .set('Authorization', `Bearer ${token}`)
      .send({ email: 'agent2@example.com', displayName: 'Agent Two', role: 'NOT_A_ROLE' })
    expect(badRole.status).toBe(400)
  })

  it('returns 404 when approving or rejecting an unknown user', async () => {
    const token = await adminToken()

    const approve = await request(app)
      .post('/api/v1/admin/users/000000000000000000000000/approve')
      .set('Authorization', `Bearer ${token}`)
    expect(approve.status).toBe(404)
    expect(approve.body.error.code).toBe('NOT_FOUND')

    const reject = await request(app)
      .post('/api/v1/admin/users/000000000000000000000000/reject')
      .set('Authorization', `Bearer ${token}`)
      .send({})
    expect(reject.status).toBe(404)
    expect(reject.body.error.code).toBe('NOT_FOUND')
  })

  it('rejects invalid rejection payloads', async () => {
    const token = await adminToken()

    const response = await request(app)
      .post('/api/v1/admin/users/000000000000000000000000/reject')
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 42 })

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('returns 409 when deciding on a non-pending account', async () => {
    const token = await adminToken()

    // Fixture users are created ACTIVE — they cannot be approved or rejected.
    const adminId = getTestUserId('admin')

    const approve = await request(app)
      .post(`/api/v1/admin/users/${adminId}/approve`)
      .set('Authorization', `Bearer ${token}`)
    expect(approve.status).toBe(409)
    expect(approve.body.error.code).toBe('INVALID_ACCOUNT_STATE')

    const reject = await request(app)
      .post(`/api/v1/admin/users/${adminId}/reject`)
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'test' })
    expect(reject.status).toBe(409)
    expect(reject.body.error.code).toBe('INVALID_ACCOUNT_STATE')
  })
})
