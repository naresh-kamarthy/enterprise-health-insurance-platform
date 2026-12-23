import request from 'supertest'
import { describe, expect, it } from 'vitest'
import type { Principal } from '@ehim/contracts'
import { app } from '../../app.ts'
import { testAccessToken } from '../../test/tokenHelper.ts'

const testPrincipals: Record<string, Principal> = {
  'member@example.com': { subject: 'usr_member_test', roles: ['POLICYHOLDER'], displayName: 'Test Member' },
}

async function login(email: string) {
  const principal = testPrincipals[email]
  if (!principal) throw new Error(`Unknown test user: ${email}`)
  return testAccessToken(principal)
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` }
}

async function underwriterToken() {
  return testAccessToken({
    subject: 'usr_underwriter_test',
    roles: ['UNDERWRITER'],
    displayName: 'Test Underwriter',
  })
}

async function referredQuote() {
  const token = await login('member@example.com')
  const response = await request(app)
    .post('/api/v1/quotes')
    .set(auth(token))
    .send({ productId: 'prd_fam_10l', memberRefs: ['self'], referForUnderwriting: true })
  expect(response.status).toBe(201)
  return { token, quote: response.body }
}

describe('underwriting', () => {
  it('refers an explicitly flagged quote and blocks acceptance while pending', async () => {
    const { token, quote } = await referredQuote()

    expect(quote.status).toBe('QUOTED')
    expect(quote.underwritingStatus).toBe('PENDING')
    expect(quote.underwritingCaseId).toMatch(/^uwc_/)

    const accept = await request(app)
      .post(`/api/v1/quotes/${quote.id}/accept`)
      .set(auth(token))
    expect(accept.status).toBe(409)
  })

  it('does not refer quotes below the threshold by default', async () => {
    const token = await login('member@example.com')

    const response = await request(app)
      .post('/api/v1/quotes')
      .set(auth(token))
      .send({ productId: 'prd_fam_10l', memberRefs: ['self'] })

    expect(response.status).toBe(201)
    expect(response.body.underwritingStatus).toBe('NOT_REQUIRED')
    expect(response.body.underwritingCaseId).toBeNull()
  })

  it('lists referred cases for underwriters and denies other roles', async () => {
    const { quote } = await referredQuote()
    const uwToken = await underwriterToken()

    const list = await request(app)
      .get('/api/v1/underwriting/cases?status=PENDING')
      .set(auth(uwToken))
    expect(list.status).toBe(200)
    const found = list.body.cases.find((c: { quoteId: string }) => c.quoteId === quote.id)
    expect(found).toBeDefined()
    expect(found.totalPremiumPaise).toBe(quote.premium.totalPremiumPaise)
    expect(found.statusHistory[0].status).toBe('PENDING')

    const memberToken = await login('member@example.com')
    const denied = await request(app)
      .get('/api/v1/underwriting/cases')
      .set(auth(memberToken))
    expect(denied.status).toBe(403)

    const unauthenticated = await request(app).get('/api/v1/underwriting/cases')
    expect(unauthenticated.status).toBe(401)
  })

  it('runs the full review lifecycle: start, decision, quote unblocked', async () => {
    const { token, quote } = await referredQuote()
    const uwToken = await underwriterToken()
    const caseId = quote.underwritingCaseId

    const premature = await request(app)
      .post(`/api/v1/underwriting/cases/${caseId}/decision`)
      .set(auth(uwToken))
      .send({ decision: 'APPROVED', rationale: 'Looks fine' })
    expect(premature.status).toBe(409)

    const started = await request(app)
      .post(`/api/v1/underwriting/cases/${caseId}/start`)
      .set(auth(uwToken))
    expect(started.status).toBe(200)
    expect(started.body.status).toBe('UNDER_REVIEW')
    expect(started.body.assignedTo).toBe('usr_underwriter_test')

    const duplicateStart = await request(app)
      .post(`/api/v1/underwriting/cases/${caseId}/start`)
      .set(auth(uwToken))
    expect(duplicateStart.status).toBe(409)

    const decided = await request(app)
      .post(`/api/v1/underwriting/cases/${caseId}/decision`)
      .set(auth(uwToken))
      .send({ decision: 'APPROVED', rationale: 'Standard risks, approved as quoted' })
    expect(decided.status).toBe(200)
    expect(decided.body.status).toBe('APPROVED')
    expect(decided.body.decidedBy).toBe('usr_underwriter_test')
    expect(decided.body.rationale).toBe('Standard risks, approved as quoted')

    const fetched = await request(app)
      .get(`/api/v1/quotes/${quote.id}`)
      .set(auth(token))
    expect(fetched.body.underwritingStatus).toBe('APPROVED')

    const accept = await request(app)
      .post(`/api/v1/quotes/${quote.id}/accept`)
      .set(auth(token))
    expect(accept.status).toBe(200)
    expect(accept.body.status).toBe('ACCEPTED')
  })

  it('declines an application and keeps the quote un-enrollable', async () => {
    const { token, quote } = await referredQuote()
    const uwToken = await underwriterToken()
    const caseId = quote.underwritingCaseId

    await request(app)
      .post(`/api/v1/underwriting/cases/${caseId}/start`)
      .set(auth(uwToken))
    const decided = await request(app)
      .post(`/api/v1/underwriting/cases/${caseId}/decision`)
      .set(auth(uwToken))
      .send({ decision: 'DECLINED', rationale: 'Declared conditions exceed appetite' })
    expect(decided.status).toBe(200)
    expect(decided.body.status).toBe('DECLINED')

    const fetched = await request(app)
      .get(`/api/v1/quotes/${quote.id}`)
      .set(auth(token))
    expect(fetched.body.underwritingStatus).toBe('DECLINED')

    const accept = await request(app)
      .post(`/api/v1/quotes/${quote.id}/accept`)
      .set(auth(token))
    expect(accept.status).toBe(409)

    const lateDecision = await request(app)
      .post(`/api/v1/underwriting/cases/${caseId}/decision`)
      .set(auth(uwToken))
      .send({ decision: 'APPROVED', rationale: 'Changed my mind' })
    expect(lateDecision.status).toBe(409)
  })

  it('denies decisions to members while admins retain full access', async () => {
    const { quote } = await referredQuote()
    const caseId = quote.underwritingCaseId
    const memberToken = await login('member@example.com')

    const memberStart = await request(app)
      .post(`/api/v1/underwriting/cases/${caseId}/start`)
      .set(auth(memberToken))
    expect(memberStart.status).toBe(403)

    const adminToken = await testAccessToken({
      subject: 'usr_admin_test',
      roles: ['PLATFORM_ADMIN'],
      displayName: 'Test Admin',
    })
    const detail = await request(app)
      .get(`/api/v1/underwriting/cases/${caseId}`)
      .set(auth(adminToken))
    expect(detail.status).toBe(200)
    expect(detail.body.id).toBe(caseId)

    const adminStart = await request(app)
      .post(`/api/v1/underwriting/cases/${caseId}/start`)
      .set(auth(adminToken))
    expect(adminStart.status).toBe(200)
  })

  it('returns 404 for unknown cases and 400 for invalid decisions', async () => {
    const uwToken = await underwriterToken()

    const missing = await request(app)
      .get('/api/v1/underwriting/cases/uwc_missing')
      .set(auth(uwToken))
    expect(missing.status).toBe(404)

    const { quote } = await referredQuote()
    const invalid = await request(app)
      .post(`/api/v1/underwriting/cases/${quote.underwritingCaseId}/decision`)
      .set(auth(uwToken))
      .send({ decision: 'MAYBE', rationale: 'x' })
    expect(invalid.status).toBe(400)
  })
})
