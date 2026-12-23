import request from 'supertest'
import { describe, expect, it } from 'vitest'
import type { Principal } from '@ehim/contracts'
import { app } from '../../app.ts'
import { testAccessToken } from '../../test/tokenHelper.ts'

const testPrincipals: Record<string, Principal> = {
  'member@example.com': { subject: 'usr_member_test', roles: ['POLICYHOLDER'], displayName: 'Test Member' },
  'member2@example.com': { subject: 'usr_member_test_2', roles: ['POLICYHOLDER'], displayName: 'Test Member Two' },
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

describe('member profiles', () => {
  it('rejects unauthenticated profile access', async () => {
    const response = await request(app).get('/api/v1/members/me')

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('AUTHENTICATION_REQUIRED')
  })

  it('denies member routes to non-policyholder roles', async () => {
    const token = await login('admin@example.com')

    const response = await request(app)
      .get('/api/v1/members/me')
      .set(auth(token))

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('FORBIDDEN')
  })

  it('provisions a profile on first access and updates it', async () => {
    const token = await login('member@example.com')

    const created = await request(app)
      .get('/api/v1/members/me')
      .set(auth(token))

    expect(created.status).toBe(200)
    expect(created.body.fullName).toBe('Test Member')
    expect(created.body.status).toBe('ACTIVE')
    expect(created.body.id).toMatch(/^mbr_/)

    const updated = await request(app)
      .patch('/api/v1/members/me')
      .set(auth(token))
      .send({
        fullName: 'Test Member Updated',
        dateOfBirth: '1990-05-15',
        gender: 'FEMALE',
        phone: '+919876543210',
        address: {
          line1: '12 Marine Drive',
          line2: null,
          city: 'Mumbai',
          state: 'Maharashtra',
          postalCode: '400020',
          country: 'IN',
        },
      })

    expect(updated.status).toBe(200)
    expect(updated.body.fullName).toBe('Test Member Updated')
    expect(updated.body.dateOfBirth).toBe('1990-05-15')
    expect(updated.body.address.city).toBe('Mumbai')

    const reread = await request(app)
      .get('/api/v1/members/me')
      .set(auth(token))

    expect(reread.body.fullName).toBe('Test Member Updated')
  })

  it('rejects invalid profile updates', async () => {
    const token = await login('member2@example.com')

    const response = await request(app)
      .patch('/api/v1/members/me')
      .set(auth(token))
      .send({ gender: 'UNKNOWN' })

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('VALIDATION_ERROR')
  })
})

describe('dependents', () => {
  it('manages dependents scoped to the caller profile', async () => {
    const token = await login('member@example.com')

    const invalid = await request(app)
      .post('/api/v1/members/me/dependents')
      .set(auth(token))
      .send({ fullName: 'Missing Fields' })

    expect(invalid.status).toBe(400)

    const created = await request(app)
      .post('/api/v1/members/me/dependents')
      .set(auth(token))
      .send({
        fullName: 'Test Child',
        relationship: 'CHILD',
        dateOfBirth: '2018-03-10',
        gender: 'OTHER',
      })

    expect(created.status).toBe(201)
    expect(created.body.relationship).toBe('CHILD')
    expect(created.body.status).toBe('ACTIVE')

    const listed = await request(app)
      .get('/api/v1/members/me/dependents')
      .set(auth(token))

    expect(listed.status).toBe(200)
    expect(listed.body.dependents.some((d: { id: string }) => d.id === created.body.id)).toBe(true)

    const updated = await request(app)
      .patch(`/api/v1/members/me/dependents/${created.body.id}`)
      .set(auth(token))
      .send({ fullName: 'Test Child Updated' })

    expect(updated.status).toBe(200)
    expect(updated.body.fullName).toBe('Test Child Updated')

    const removed = await request(app)
      .delete(`/api/v1/members/me/dependents/${created.body.id}`)
      .set(auth(token))

    expect(removed.status).toBe(204)

    const relisted = await request(app)
      .get('/api/v1/members/me/dependents')
      .set(auth(token))

    expect(relisted.body.dependents.some((d: { id: string }) => d.id === created.body.id)).toBe(false)

    const updateRemoved = await request(app)
      .patch(`/api/v1/members/me/dependents/${created.body.id}`)
      .set(auth(token))
      .send({ fullName: 'Should Fail' })

    expect(updateRemoved.status).toBe(404)
  })

  it('does not expose another member\'s dependents', async () => {
    const memberToken = await login('member@example.com')
    const otherToken = await login('member2@example.com')

    const foreignDependent = await request(app)
      .post('/api/v1/members/me/dependents')
      .set(auth(memberToken))
      .send({
        fullName: 'Member Dependent',
        relationship: 'SPOUSE',
        dateOfBirth: '1992-01-01',
        gender: 'FEMALE',
      })

    expect(foreignDependent.status).toBe(201)

    const otherList = await request(app)
      .get('/api/v1/members/me/dependents')
      .set(auth(otherToken))

    expect(otherList.body.dependents.some((d: { id: string }) => d.id === foreignDependent.body.id)).toBe(false)

    const crossDelete = await request(app)
      .delete(`/api/v1/members/me/dependents/${foreignDependent.body.id}`)
      .set(auth(otherToken))

    expect(crossDelete.status).toBe(404)
  })
})

describe('member directory lookup', () => {
  it('lets staff resolve member IDs to names', async () => {
    const memberToken = await login('member@example.com')
    const member2Token = await login('member2@example.com')
    const adminToken = await login('admin@example.com')

    const first = await request(app).get('/api/v1/members/me').set(auth(memberToken))
    const second = await request(app).get('/api/v1/members/me').set(auth(member2Token))
    const ids = `${first.body.id},${second.body.id}`

    const response = await request(app)
      .get(`/api/v1/members/lookup?ids=${encodeURIComponent(ids)}`)
      .set(auth(adminToken))

    expect(response.status).toBe(200)
    expect(response.body.members).toHaveLength(2)
    expect(response.body.members.map((m: { fullName: string }) => m.fullName)).toEqual(
      expect.arrayContaining(['Test Member Updated', 'Test Member Two']),
    )
    expect(response.body.members.every((m: { id: string }) => ids.includes(m.id))).toBe(true)
  })

  it('denies the lookup to policyholders', async () => {
    const token = await login('member@example.com')
    const response = await request(app).get('/api/v1/members/lookup?ids=mbr_test').set(auth(token))
    expect(response.status).toBe(403)
  })

  it('rejects unauthenticated lookups', async () => {
    const response = await request(app).get('/api/v1/members/lookup?ids=mbr_test')
    expect(response.status).toBe(401)
  })
})

describe('member directory search', () => {
  it('lets staff search members by name', async () => {
    const memberToken = await login('member@example.com')
    const adminToken = await login('admin@example.com')
    await request(app).get('/api/v1/members/me').set(auth(memberToken))

    const response = await request(app)
      .get('/api/v1/members/search?q=Member%20Updated')
      .set(auth(adminToken))

    expect(response.status).toBe(200)
    expect(response.body.members.length).toBeGreaterThan(0)
    expect(response.body.members[0].fullName).toContain('Test Member Updated')
    expect(response.body.members[0].id).toMatch(/^mbr_/)
  })

  it('validates the query and denies policyholders', async () => {
    const adminToken = await login('admin@example.com')
    const memberToken = await login('member@example.com')

    const tooShort = await request(app)
      .get('/api/v1/members/search?q=x')
      .set(auth(adminToken))
    expect(tooShort.status).toBe(400)

    const tooLong = await request(app)
      .get(`/api/v1/members/search?q=${'x'.repeat(101)}`)
      .set(auth(adminToken))
    expect(tooLong.status).toBe(400)

    const denied = await request(app)
      .get('/api/v1/members/search?q=test')
      .set(auth(memberToken))
    expect(denied.status).toBe(403)
  })
})

describe('member profile by id (staff)', () => {
  it('lets staff fetch a profile and its dependents by member id', async () => {
    const memberToken = await login('member@example.com')
    const adminToken = await login('admin@example.com')

    const me = await request(app).get('/api/v1/members/me').set(auth(memberToken))
    const memberId = me.body.id as string

    const dependent = await request(app)
      .post('/api/v1/members/me/dependents')
      .set(auth(memberToken))
      .send({
        fullName: 'Staff View Dependent',
        relationship: 'PARENT',
        dateOfBirth: '1960-01-01',
        gender: 'MALE',
      })
    expect(dependent.status).toBe(201)

    const profile = await request(app)
      .get(`/api/v1/members/${memberId}`)
      .set(auth(adminToken))
    expect(profile.status).toBe(200)
    expect(profile.body.id).toBe(memberId)

    const dependents = await request(app)
      .get(`/api/v1/members/${memberId}/dependents`)
      .set(auth(adminToken))
    expect(dependents.status).toBe(200)
    expect(
      dependents.body.dependents.some((d: { id: string }) => d.id === dependent.body.id),
    ).toBe(true)
  })

  it('returns 404 for unknown member ids and denies policyholders', async () => {
    const adminToken = await login('admin@example.com')
    const memberToken = await login('member@example.com')

    const missingProfile = await request(app)
      .get('/api/v1/members/mbr_missing')
      .set(auth(adminToken))
    expect(missingProfile.status).toBe(404)

    const missingDependents = await request(app)
      .get('/api/v1/members/mbr_missing/dependents')
      .set(auth(adminToken))
    expect(missingDependents.status).toBe(404)

    const me = await request(app).get('/api/v1/members/me').set(auth(memberToken))
    const deniedProfile = await request(app)
      .get(`/api/v1/members/${me.body.id}`)
      .set(auth(memberToken))
    expect(deniedProfile.status).toBe(403)

    const deniedDependents = await request(app)
      .get(`/api/v1/members/${me.body.id}/dependents`)
      .set(auth(memberToken))
    expect(deniedDependents.status).toBe(403)
  })
})

describe('dependent edge cases', () => {
  it('rejects invalid dependent updates and deletes', async () => {
    const token = await login('member2@example.com')

    const invalidUpdate = await request(app)
      .patch('/api/v1/members/me/dependents/dep_missing')
      .set(auth(token))
      .send({ relationship: 'NOPE' })
    expect(invalidUpdate.status).toBe(400)

    const missingDelete = await request(app)
      .delete('/api/v1/members/me/dependents/dep_missing')
      .set(auth(token))
    expect(missingDelete.status).toBe(404)

    const invalidCreate = await request(app)
      .post('/api/v1/members/me/dependents')
      .set(auth(token))
      .send({ fullName: 'Bad', relationship: 'CHILD', dateOfBirth: 'not-a-date', gender: 'MALE' })
    expect(invalidCreate.status).toBe(400)
  })
})
