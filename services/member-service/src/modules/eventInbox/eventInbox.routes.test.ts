import request from 'supertest'
import { describe, expect, it } from 'vitest'
import type { Principal } from '@ehim/contracts'
import { app } from '../../app.ts'
import { testAccessToken } from '../../test/tokenHelper.ts'
import { eventInboxRepository } from './eventInbox.container.ts'

const testPrincipals: Record<string, Principal> = {
  'member@example.com': { subject: 'usr_member_test', roles: ['POLICYHOLDER'], displayName: 'Test Member' },
  'member2@example.com': { subject: 'usr_member_test_2', roles: ['POLICYHOLDER'], displayName: 'Test Member Two' },
  'member3@example.com': { subject: 'usr_member_test_3', roles: ['POLICYHOLDER'], displayName: 'Test Member Three' },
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

async function provisionMember(email: string) {
  const token = await login(email)
  const response = await request(app).get('/api/v1/members/me').set(auth(token))
  expect(response.status).toBe(200)
  return { token, memberId: response.body.id as string }
}

describe('member event inbox', () => {
  it('rejects unauthenticated event access', async () => {
    const response = await request(app).get('/api/v1/members/me/events')

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('AUTHENTICATION_REQUIRED')
  })

  it('denies event routes to non-policyholder roles', async () => {
    const token = await login('admin@example.com')

    const response = await request(app)
      .get('/api/v1/members/me/events')
      .set(auth(token))

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('FORBIDDEN')
  })

  it('returns 404 when the caller has no member profile', async () => {
    const token = await login('member3@example.com')

    const response = await request(app)
      .get('/api/v1/members/me/events')
      .set(auth(token))

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('NOT_FOUND')
  })

  it('lists events for the authenticated member only, newest first', async () => {
    const { token, memberId } = await provisionMember('member@example.com')
    const other = await provisionMember('member2@example.com')

    const now = Date.now()
    await eventInboxRepository.insertEvent({
      id: 'evt_old',
      type: 'claims.claim.received',
      aggregateId: 'clm_old',
      memberId,
      coverageId: 'cov_1',
      occurredAt: new Date(now - 60_000),
      receivedAt: new Date(now - 60_000),
    })
    await eventInboxRepository.insertEvent({
      id: 'evt_new',
      type: 'claims.claim.decided',
      aggregateId: 'clm_new',
      memberId,
      coverageId: 'cov_1',
      occurredAt: new Date(now),
      receivedAt: new Date(now),
    })
    await eventInboxRepository.insertEvent({
      id: 'evt_other',
      type: 'claims.claim.decided',
      aggregateId: 'clm_other',
      memberId: other.memberId,
      coverageId: 'cov_9',
      occurredAt: new Date(now),
      receivedAt: new Date(now),
    })

    const response = await request(app)
      .get('/api/v1/members/me/events')
      .set(auth(token))

    expect(response.status).toBe(200)
    const ids = response.body.events.map((event: { id: string }) => event.id)
    expect(ids).toEqual(['evt_new', 'evt_old'])
    expect(response.body.events[0]).toMatchObject({
      type: 'claims.claim.decided',
      aggregateId: 'clm_new',
      memberId,
      coverageId: 'cov_1',
    })
  })

  it('deduplicates event inserts by event id', async () => {
    const { memberId } = await provisionMember('member@example.com')
    const record = {
      id: 'evt_dupe',
      type: 'coverage.enrollment.activated',
      aggregateId: 'cov_1',
      memberId,
      coverageId: 'cov_1',
      occurredAt: new Date(),
      receivedAt: new Date(),
    }

    expect(await eventInboxRepository.insertEvent(record)).toBe(true)
    expect(await eventInboxRepository.insertEvent(record)).toBe(false)
  })

  it('honours the limit query parameter and rejects invalid values', async () => {
    const { token } = await provisionMember('member@example.com')

    const limited = await request(app)
      .get('/api/v1/members/me/events?limit=1')
      .set(auth(token))
    expect(limited.status).toBe(200)
    expect(limited.body.events.length).toBeLessThanOrEqual(1)

    const invalid = await request(app)
      .get('/api/v1/members/me/events?limit=0')
      .set(auth(token))
    expect(invalid.status).toBe(400)
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR')
  })
})
