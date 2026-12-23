import request from 'supertest'
import { describe, expect, it } from 'vitest'
import type { Principal } from '@ehim/contracts'
import { app } from '../../app.ts'
import { testAccessToken } from '../../test/tokenHelper.ts'
import { stubCoverages, stubPlanVersions } from '../../test/stubDownstreams.ts'

const testPrincipals: Record<string, Principal> = {
  'member@example.com': { subject: 'usr_member_test', roles: ['POLICYHOLDER'], displayName: 'Test Member' },
  'admin@example.com': { subject: 'usr_admin_test', roles: ['PLATFORM_ADMIN'], displayName: 'Test Admin' },
  'examiner@example.com': { subject: 'usr_examiner_test', roles: ['CLAIMS_ANALYST'], displayName: 'Test Examiner' },
}

// Dedicated coverage for adjudication tests so claims never overlap the
// ±90-day duplicate-signal window used by other cases.
const baseCoverage = stubCoverages.get('cov_active')
if (baseCoverage) {
  stubCoverages.set('cov_adj', { ...baseCoverage, id: 'cov_adj' })
}

async function login(email: string) {
  const principal = testPrincipals[email]
  if (!principal) throw new Error(`Unknown test user: ${email}`)
  return testAccessToken(principal)
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` }
}

let idemCounter = 0
function idemKey() {
  idemCounter += 1
  return `adj-idem-${String(idemCounter).padStart(6, '0')}`
}

async function createClaim(token: string, overrides: Record<string, unknown> = {}) {
  const response = await request(app)
    .post('/api/v1/claims')
    .set(auth(token))
    .set('Idempotency-Key', idemKey())
    .send({
      coverageId: 'cov_adj',
      serviceDateFrom: '2026-06-10',
      diagnosisCodes: ['J06.9'],
      procedureCodes: ['PROC-001'],
      description: 'Inpatient treatment',
      claimedAmountPaise: 1850000,
      ...overrides,
    })
  expect(response.status).toBe(201)
  return response.body as {
    id: string
    status: string
    decisionSource: string | null
    autoAdjudication: {
      outcome: string
      engine: string
    } | null
  }
}

describe('claim auto-adjudication', () => {
  it('rejects unauthenticated adjudication', async () => {
    const response = await request(app)
      .post('/api/v1/claims/clm_missing/adjudicate')
      .send({})
    expect(response.status).toBe(401)
  })

  it('rejects adjudication by non-review roles', async () => {
    const memberToken = await login('member@example.com')
    const response = await request(app)
      .post('/api/v1/claims/clm_any/adjudicate')
      .set(auth(memberToken))
      .send({})
    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('FORBIDDEN')
  })

  it('returns NOT_FOUND for an unknown claim', async () => {
    const examinerToken = await login('examiner@example.com')
    const response = await request(app)
      .post('/api/v1/claims/clm_missing/adjudicate')
      .set(auth(examinerToken))
      .send({})
    expect(response.status).toBe(404)
  })

  it('enforces separation of duties for the submitter', async () => {
    const adminToken = await login('admin@example.com')
    const claim = await createClaim(adminToken, {
      coverageId: 'cov_agg',
      serviceDateFrom: '2026-07-01',
    })
    const response = await request(app)
      .post(`/api/v1/claims/${claim.id}/adjudicate`)
      .set(auth(adminToken))
      .send({})
    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('SEPARATION_OF_DUTIES')
  })

  it('dry-runs without persisting, then approves a clean claim', async () => {
    const memberToken = await login('member@example.com')
    const examinerToken = await login('examiner@example.com')
    const claim = await createClaim(memberToken, { serviceDateFrom: '2026-06-10' })

    const dryRun = await request(app)
      .post(`/api/v1/claims/${claim.id}/adjudicate`)
      .set(auth(examinerToken))
      .send({ dryRun: true })
    expect(dryRun.status).toBe(200)
    expect(dryRun.body.outcome).toBe('APPROVED')
    expect(dryRun.body.applied).toBe(false)
    expect(dryRun.body.claim.status).toBe('RECEIVED')

    const applied = await request(app)
      .post(`/api/v1/claims/${claim.id}/adjudicate`)
      .set(auth(examinerToken))
      .send({})
    expect(applied.status).toBe(200)
    expect(applied.body.outcome).toBe('APPROVED')
    expect(applied.body.applied).toBe(true)

    const decided = applied.body.claim
    expect(decided.status).toBe('APPROVED')
    expect(decided.decisionSource).toBe('AUTOMATION')
    expect(decided.approvedAmountPaise).toBe(1850000)
    // deductible 500 INR -> 50_000 paise; copay 10% on the 1_800_000 remainder
    expect(decided.deductiblePaise).toBe(50000)
    expect(decided.copayPaise).toBe(180000)
    expect(decided.payableAmountPaise).toBe(1620000)
    expect(decided.autoAdjudication.outcome).toBe('APPROVED')
    expect(decided.autoAdjudication.engine).toBe('claims.rules.auto_adjudication')
    expect(decided.statusHistory.at(-1).changedBy).toBe('system:auto-adjudication')

    const fetched = await request(app)
      .get(`/api/v1/claims/${claim.id}`)
      .set(auth(memberToken))
    expect(fetched.status).toBe(200)
    expect(fetched.body.status).toBe('APPROVED')
    expect(fetched.body.decisionSource).toBe('AUTOMATION')
  })

  it('escalates claims with open risk signals to human review', async () => {
    const memberToken = await login('member@example.com')
    const examinerToken = await login('examiner@example.com')
    // Above the high-value signal threshold and the auto-adjudication cap,
    // and above the prior-authorization threshold without a linked PA.
    const claim = await createClaim(memberToken, {
      serviceDateFrom: '2026-09-01',
      claimedAmountPaise: 60000000,
    })

    const response = await request(app)
      .post(`/api/v1/claims/${claim.id}/adjudicate`)
      .set(auth(examinerToken))
      .send({})
    expect(response.status).toBe(200)
    expect(response.body.outcome).toBe('ESCALATED')

    const decided = response.body.claim
    expect(decided.status).toBe('UNDER_REVIEW')
    expect(decided.decisionSource).toBeNull()
    expect(decided.autoAdjudication.outcome).toBe('ESCALATED')
    expect(decided.statusHistory.at(-1).changedBy).toBe('system:auto-adjudication')
  })

  it('partially approves when the payout would exceed the sum insured', async () => {
    const memberToken = await login('member@example.com')
    const examinerToken = await login('examiner@example.com')

    const key = 'prd_fam_10l:plv_fam_v1'
    const original = stubPlanVersions.get(key)
    stubPlanVersions.set(key, {
      ...(original as Record<string, unknown>),
      benefitRules: {
        sumInsured: 1000,
        roomRentCapPerDay: null,
        copayPercent: 10,
        exclusions: [],
      },
    })
    try {
      // cov_agg has no decided payouts yet, so the shrunken sum insured is
      // fully available to this claim.
      const claim = await createClaim(memberToken, {
        coverageId: 'cov_agg',
        serviceDateFrom: '2026-12-15',
        serviceDateTo: '2026-12-17',
        claimedAmountPaise: 400000,
      })

      const response = await request(app)
        .post(`/api/v1/claims/${claim.id}/adjudicate`)
        .set(auth(examinerToken))
        .send({})
      expect(response.status).toBe(200)
      expect(response.body.outcome).toBe('PARTIALLY_APPROVED')

      const decided = response.body.claim
      expect(decided.status).toBe('PARTIALLY_APPROVED')
      expect(decided.approvedAmountPaise).toBeLessThan(400000)
      expect(decided.payableAmountPaise).toBeLessThanOrEqual(100000)
      expect(decided.decisionSource).toBe('AUTOMATION')
    } finally {
      if (original) stubPlanVersions.set(key, original)
    }
  })

  it('sweeps the RECEIVED queue via the review adjudicate endpoint', async () => {
    const memberToken = await login('member@example.com')
    const examinerToken = await login('examiner@example.com')
    const claim = await createClaim(memberToken, { serviceDateFrom: '2026-02-15' })

    const response = await request(app)
      .post('/api/v1/review/adjudicate')
      .set(auth(examinerToken))
      .send({ limit: 50 })
    expect(response.status).toBe(200)
    const processed = response.body.claims as { id: string; status: string }[]
    const hit = processed.find((entry) => entry.id === claim.id)
    expect(hit?.status).toBe('APPROVED')
  })
})
