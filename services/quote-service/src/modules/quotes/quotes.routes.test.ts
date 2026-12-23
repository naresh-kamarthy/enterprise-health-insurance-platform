import request from 'supertest'
import { describe, expect, it } from 'vitest'
import type { Principal } from '@ehim/contracts'
import { app } from '../../app.ts'
import { testAccessToken } from '../../test/tokenHelper.ts'

const testPrincipals: Record<string, Principal> = {
  'member@example.com': { subject: 'usr_member_test', roles: ['POLICYHOLDER'], displayName: 'Test Member' },
  'agent@example.com': { subject: 'usr_agent_test', roles: ['AGENT'], displayName: 'Test Agent' },
  'other@example.com': { subject: 'usr_other_test', roles: ['POLICYHOLDER'], displayName: 'Test Other' },
}

async function login(email: string) {
  const principal = testPrincipals[email]
  if (!principal) throw new Error(`Unknown test user: ${email}`)
  return testAccessToken(principal)
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` }
}

const eligibleRefs = ['self', 'dep_spouse', 'dep_child']

describe('quotes', () => {
  it('rejects unauthenticated access', async () => {
    const response = await request(app).post('/api/v1/quotes').send({ productId: 'prd_fam_10l' })

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('AUTHENTICATION_REQUIRED')
  })

  it('creates a deterministic quote with premium breakdown and expiry', async () => {
    const token = await login('member@example.com')

    const response = await request(app)
      .post('/api/v1/quotes')
      .set(auth(token))
      .send({ productId: 'prd_fam_10l', memberRefs: eligibleRefs })

    expect(response.status).toBe(201)
    expect(response.body.id).toMatch(/^quo_/)
    expect(response.body.status).toBe('QUOTED')
    expect(response.body.memberId).toBe('mbr_test_1')
    expect(response.body.agentId).toBe('agt_test_1')
    expect(response.body.agentName).toBe('Test Agent')
    expect(response.body.planVersion).toBe(1)
    expect(response.body.members).toHaveLength(3)

    // self(36y, +2000bps) + spouse(34y, +2000bps age +4000bps rel) + child(8y, +3000bps rel)
    // subtotal 615000 paise - 1000bps floater discount - 1800bps GST = 653130 paise
    expect(response.body.premium.totalPremiumPaise).toBe(653130)
    expect(response.body.premium.gstBps).toBe(1800)
    expect(new Date(response.body.expiresAt).getTime()).toBeGreaterThan(Date.now())
  })

  it('fetches a quote by id and enforces ownership', async () => {
    const token = await login('member@example.com')
    const otherToken = await login('other@example.com')

    const created = await request(app)
      .post('/api/v1/quotes')
      .set(auth(token))
      .send({ productId: 'prd_fam_10l', memberRefs: ['self'] })
    expect(created.status).toBe(201)

    const fetched = await request(app)
      .get(`/api/v1/quotes/${created.body.id}`)
      .set(auth(token))
    expect(fetched.status).toBe(200)
    expect(fetched.body.id).toBe(created.body.id)

    const foreign = await request(app)
      .get(`/api/v1/quotes/${created.body.id}`)
      .set(auth(otherToken))
    expect(foreign.status).toBe(404)

    const list = await request(app).get('/api/v1/quotes').set(auth(token))
    expect(list.status).toBe(200)
    expect(list.body.quotes.some((q: { id: string }) => q.id === created.body.id)).toBe(true)
  })

  it('rejects quotes when default dependents include an over-age child', async () => {
    const token = await login('member@example.com')

    const response = await request(app)
      .post('/api/v1/quotes')
      .set(auth(token))
      .send({ productId: 'prd_fam_10l' })

    expect(response.status).toBe(422)
    expect(response.body.error.code).toBe('QUOTE_INELIGIBLE')
    expect(
      response.body.error.issues.some(
        (issue: { code: string }) => issue.code === 'EXCEEDS_MAX_CHILD_AGE',
      ),
    ).toBe(true)
  })

  it('rejects dependents on INDIVIDUAL plans', async () => {
    const token = await login('member@example.com')

    const response = await request(app)
      .post('/api/v1/quotes')
      .set(auth(token))
      .send({ productId: 'prd_ind_5l', memberRefs: ['self', 'dep_child'] })

    expect(response.status).toBe(422)
    expect(response.body.error.code).toBe('QUOTE_INELIGIBLE')
    expect(
      response.body.error.issues.every(
        (issue: { code: string }) => issue.code === 'RELATIONSHIP_NOT_ALLOWED',
      ),
    ).toBe(true)
  })

  it('rejects DRAFT plan versions and unknown member refs', async () => {
    const token = await login('member@example.com')

    const draftVersion = await request(app)
      .post('/api/v1/quotes')
      .set(auth(token))
      .send({ productId: 'prd_fam_10l', planVersionId: 'plv_fam_draft', memberRefs: ['self'] })
    expect(draftVersion.status).toBe(409)
    expect(draftVersion.body.error.code).toBe('PLAN_NOT_QUOTABLE')

    const unknownRef = await request(app)
      .post('/api/v1/quotes')
      .set(auth(token))
      .send({ productId: 'prd_fam_10l', memberRefs: ['self', 'dep_nonexistent'] })
    expect(unknownRef.status).toBe(400)
  })

  it('returns 404 for unknown products and 502 when downstream fails', async () => {
    const token = await login('member@example.com')

    const missing = await request(app)
      .post('/api/v1/quotes')
      .set(auth(token))
      .send({ productId: 'prd_missing', memberRefs: ['self'] })
    expect(missing.status).toBe(404)

    const broken = await request(app)
      .post('/api/v1/quotes')
      .set(auth(token))
      .send({ productId: 'prd_broken', memberRefs: ['self'] })
    expect(broken.status).toBe(502)
    expect(broken.body.error.code).toBe('DOWNSTREAM_UNAVAILABLE')
  })

  it('accepts a quote idempotently and enforces ownership', async () => {
    const token = await login('member@example.com')
    const otherToken = await login('other@example.com')

    const created = await request(app)
      .post('/api/v1/quotes')
      .set(auth(token))
      .send({ productId: 'prd_fam_10l', memberRefs: ['self'] })
    expect(created.status).toBe(201)

    const accepted = await request(app)
      .post(`/api/v1/quotes/${created.body.id}/accept`)
      .set(auth(token))
    expect(accepted.status).toBe(200)
    expect(accepted.body.status).toBe('ACCEPTED')

    const replay = await request(app)
      .post(`/api/v1/quotes/${created.body.id}/accept`)
      .set(auth(token))
    expect(replay.status).toBe(200)
    expect(replay.body.status).toBe('ACCEPTED')

    const foreign = await request(app)
      .post(`/api/v1/quotes/${created.body.id}/accept`)
      .set(auth(otherToken))
    expect(foreign.status).toBe(404)

    const missing = await request(app)
      .post('/api/v1/quotes/quo_missing/accept')
      .set(auth(token))
    expect(missing.status).toBe(404)
  })

  it('rates an explicit member list without persisting a quote', async () => {
    const token = await login('member@example.com')
    const before = await request(app).get('/api/v1/quotes').set(auth(token))

    const response = await request(app)
      .post('/api/v1/quotes/rate')
      .set(auth(token))
      .send({
        productId: 'prd_fam_10l',
        members: [
          { relationship: 'SELF', dateOfBirth: '1990-05-15' },
          { relationship: 'CHILD', dateOfBirth: '2018-06-01' },
        ],
      })

    expect(response.status).toBe(200)
    expect(response.body.eligible).toBe(true)
    expect(response.body.planVersion).toBe(1)
    expect(response.body.members).toHaveLength(2)
    expect(response.body.members[0].memberRef).toBe('m1')
    expect(response.body.premium.totalPremiumPaise).toBeGreaterThan(0)

    const list = await request(app).get('/api/v1/quotes').set(auth(token))
    expect(list.body.quotes).toHaveLength(before.body.quotes.length)
  })

  it('returns eligibility issues for ineligible rating inputs', async () => {
    const token = await login('member@example.com')

    const response = await request(app)
      .post('/api/v1/quotes/rate')
      .set(auth(token))
      .send({
        productId: 'prd_fam_10l',
        members: [{ relationship: 'SELF', dateOfBirth: '1880-01-01' }],
      })

    expect(response.status).toBe(200)
    expect(response.body.eligible).toBe(false)
    expect(response.body.issues[0].code).toBe('AGE_OUT_OF_RANGE')
    expect(response.body.premium).toBeNull()
  })

  it('denies rating to roles outside the rating set', async () => {
    const underwriterToken = await testAccessToken({
      subject: 'usr_underwriter_test',
      roles: ['UNDERWRITER'],
      displayName: 'Test Underwriter',
    })

    const response = await request(app)
      .post('/api/v1/quotes/rate')
      .set(auth(underwriterToken))
      .send({
        productId: 'prd_fam_10l',
        members: [{ relationship: 'SELF', dateOfBirth: '1990-05-15' }],
      })

    expect(response.status).toBe(403)
  })

  it('requires an assigned agent for self-service quotes', async () => {
    const token = await login('other@example.com')

    const response = await request(app)
      .post('/api/v1/quotes')
      .set(auth(token))
      .send({ productId: 'prd_fam_10l', memberRefs: ['self'] })

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('AGENT_REQUIRED')
  })

  it('denies quote creation to non-quote roles', async () => {
    const providerToken = await testAccessToken({
      subject: 'usr_provider_test',
      roles: ['PROVIDER_STAFF'],
      displayName: 'Test Provider',
    })

    const response = await request(app)
      .post('/api/v1/quotes')
      .set(auth(providerToken))
      .send({ productId: 'prd_fam_10l', memberRefs: ['self'] })
    expect(response.status).toBe(403)
  })

  it('covers agent attribution and member-id edge cases', async () => {
    const adminToken = await testAccessToken({
      subject: 'usr_admin_test',
      roles: ['PLATFORM_ADMIN'],
      displayName: 'Test Admin',
    })
    const agentToken = await login('agent@example.com')
    const memberToken = await login('member@example.com')

    // Policyholders cannot pass memberId or agentId.
    const memberScoped = await request(app)
      .post('/api/v1/quotes')
      .set(auth(memberToken))
      .send({ productId: 'prd_fam_10l', memberId: 'mbr_test_1', memberRefs: ['self'] })
    expect(memberScoped.status).toBe(403)

    const memberAgent = await request(app)
      .post('/api/v1/quotes')
      .set(auth(memberToken))
      .send({ productId: 'prd_fam_10l', agentId: 'agt_test_1', memberRefs: ['self'] })
    expect(memberAgent.status).toBe(403)

    // Agents must supply memberId for assisted quotes.
    const agentNoMember = await request(app)
      .post('/api/v1/quotes')
      .set(auth(agentToken))
      .send({ productId: 'prd_fam_10l', memberRefs: ['self'] })
    expect(agentNoMember.status).toBe(400)
    expect(agentNoMember.body.error.code).toBe('VALIDATION_ERROR')

    // Unknown member profile.
    const missingProfile = await request(app)
      .post('/api/v1/quotes')
      .set(auth(adminToken))
      .send({ productId: 'prd_fam_10l', memberId: 'mbr_missing', memberRefs: ['self'] })
    expect(missingProfile.status).toBe(404)

    // Unknown plan version id.
    const missingVersion = await request(app)
      .post('/api/v1/quotes')
      .set(auth(memberToken))
      .send({ productId: 'prd_fam_10l', planVersionId: 'plv_missing', memberRefs: ['self'] })
    expect(missingVersion.status).toBe(404)

    // Agent lookup failures.
    const missingAgent = await request(app)
      .post('/api/v1/quotes')
      .set(auth(adminToken))
      .send({
        productId: 'prd_fam_10l',
        memberId: 'mbr_test_1',
        agentId: 'agt_missing',
        memberRefs: ['self'],
      })
    expect(missingAgent.status).toBe(404)

    const suspendedAgent = await request(app)
      .post('/api/v1/quotes')
      .set(auth(adminToken))
      .send({
        productId: 'prd_fam_10l',
        memberId: 'mbr_test_1',
        agentId: 'agt_test_suspended',
        memberRefs: ['self'],
      })
    expect(suspendedAgent.status).toBe(404)

    const expiredAgent = await request(app)
      .post('/api/v1/quotes')
      .set(auth(adminToken))
      .send({
        productId: 'prd_fam_10l',
        memberId: 'mbr_test_1',
        agentId: 'agt_test_expired',
        memberRefs: ['self'],
      })
    expect(expiredAgent.status).toBe(409)
    expect(expiredAgent.body.error.code).toBe('LICENSE_EXPIRED')
  })

  it('covers non-quotable products and versions', async () => {
    const memberToken = await login('member@example.com')

    const draftProduct = await request(app)
      .post('/api/v1/quotes')
      .set(auth(memberToken))
      .send({ productId: 'prd_draft', memberRefs: ['self'] })
    expect(draftProduct.status).toBe(409)
    expect(draftProduct.body.error.code).toBe('PLAN_NOT_QUOTABLE')

    const noVersion = await request(app)
      .post('/api/v1/quotes')
      .set(auth(memberToken))
      .send({ productId: 'prd_nover', memberRefs: ['self'] })
    expect(noVersion.status).toBe(409)
    expect(noVersion.body.error.code).toBe('PLAN_NOT_QUOTABLE')
  })

  it('covers agent-scoped quote listing, fetch, and underwriting referral', async () => {
    const adminToken = await testAccessToken({
      subject: 'usr_admin_test',
      roles: ['PLATFORM_ADMIN'],
      displayName: 'Test Admin',
    })
    const agentToken = await login('agent@example.com')

    // Assisted quote attributed to the agent.
    const created = await request(app)
      .post('/api/v1/quotes')
      .set(auth(adminToken))
      .send({
        productId: 'prd_fam_10l',
        memberId: 'mbr_test_1',
        agentId: 'agt_test_1',
        memberRefs: ['self'],
        referForUnderwriting: true,
      })
    expect(created.status).toBe(201)
    expect(created.body.agentId).toBe('agt_test_1')
    expect(created.body.underwritingStatus).toBeTruthy()

    // The assigned agent can list and fetch the quote.
    const agentList = await request(app).get('/api/v1/quotes').set(auth(agentToken))
    expect(agentList.status).toBe(200)
    expect(agentList.body.quotes.some((q: { id: string }) => q.id === created.body.id)).toBe(true)

    const agentFetch = await request(app)
      .get(`/api/v1/quotes/${created.body.id}`)
      .set(auth(agentToken))
    expect(agentFetch.status).toBe(200)

    // The quote is owned by the member profile's user; accept or reject
    // depending on whether the underwriting referral blocks enrollment.
    const memberToken = await login('member@example.com')
    const accept = await request(app)
      .post(`/api/v1/quotes/${created.body.id}/accept`)
      .set(auth(memberToken))
    expect([200, 409]).toContain(accept.status)
  })

  it('covers rate endpoint product and version failures', async () => {
    const memberToken = await login('member@example.com')
    const members = [{ relationship: 'SELF', dateOfBirth: '1990-05-15' }]

    const missingProduct = await request(app)
      .post('/api/v1/quotes/rate')
      .set(auth(memberToken))
      .send({ productId: 'prd_missing', members })
    expect(missingProduct.status).toBe(404)

    const draftProduct = await request(app)
      .post('/api/v1/quotes/rate')
      .set(auth(memberToken))
      .send({ productId: 'prd_draft', members })
    expect(draftProduct.status).toBe(409)

    const missingVersion = await request(app)
      .post('/api/v1/quotes/rate')
      .set(auth(memberToken))
      .send({ productId: 'prd_fam_10l', planVersionId: 'plv_missing', members })
    expect(missingVersion.status).toBe(404)

    const noVersion = await request(app)
      .post('/api/v1/quotes/rate')
      .set(auth(memberToken))
      .send({ productId: 'prd_nover', members })
    expect(noVersion.status).toBe(409)

    const downstream = await request(app)
      .post('/api/v1/quotes/rate')
      .set(auth(memberToken))
      .send({ productId: 'prd_broken', members })
    expect(downstream.status).toBe(502)
    expect(downstream.body.error.code).toBe('DOWNSTREAM_UNAVAILABLE')
  })
})
