import request from 'supertest'
import { describe, expect, it } from 'vitest'
import type { Principal } from '@ehim/contracts'
import { app } from '../../app.ts'
import { testAccessToken } from '../../test/tokenHelper.ts'
import { IntakeEventModel } from './infrastructure/mongoModels.ts'

const testPrincipals: Record<string, Principal> = {
  'member@example.com': { subject: 'usr_member_test', roles: ['POLICYHOLDER'], displayName: 'Test Member' },
  'other@example.com': { subject: 'usr_other_test', roles: ['POLICYHOLDER'], displayName: 'Test Other' },
  'provider@example.com': { subject: 'usr_provider_test', roles: ['PROVIDER_STAFF'], displayName: 'Test Provider' },
  'examiner@example.com': { subject: 'usr_examiner_test', roles: ['CLAIMS_ANALYST'], displayName: 'Test Examiner' },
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

let idemCounter = 0
function idemKey() {
  idemCounter += 1
  return `intake-idem-${String(idemCounter).padStart(6, '0')}`
}

const validPriorAuthorization = {
  coverageId: 'cov_active',
  procedureCode: 'PROC-001',
  procedureDescription: 'MRI scan',
  serviceDate: '2026-06-15',
  requestedAmountPaise: 2500000,
}

const validClaim = {
  coverageId: 'cov_active',
  serviceDateFrom: '2026-06-10',
  serviceDateTo: '2026-06-12',
  diagnosisCodes: ['J06.9'],
  procedureCodes: ['PROC-001'],
  description: 'Inpatient treatment',
  claimedAmountPaise: 1850000,
}

describe('prior authorization intake', () => {
  it('rejects unauthenticated submission', async () => {
    const response = await request(app)
      .post('/api/v1/prior-authorizations')
      .set('Idempotency-Key', idemKey())
      .send(validPriorAuthorization)

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('AUTHENTICATION_REQUIRED')
  })

  it('rejects submission without an Idempotency-Key', async () => {
    const token = await login('member@example.com')
    const response = await request(app)
      .post('/api/v1/prior-authorizations')
      .set(auth(token))
      .send(validPriorAuthorization)

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('creates a prior authorization with reference, status, and history', async () => {
    const token = await login('member@example.com')
    const response = await request(app)
      .post('/api/v1/prior-authorizations')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({ ...validPriorAuthorization, procedureCode: 'PROC-100' })

    expect(response.status).toBe(201)
    expect(response.body.reference).toMatch(/^PA-\d{4}-\d{6}$/)
    expect(response.body.status).toBe('SUBMITTED')
    expect(response.body.memberId).toBe('mbr_test_1')
    expect(response.body.coverageId).toBe('cov_active')
    expect(response.body.providerId).toBeNull()
    expect(response.body.statusHistory).toHaveLength(1)
    expect(response.body.statusHistory[0].status).toBe('SUBMITTED')
  })

  it('replays the same Idempotency-Key without creating a duplicate', async () => {
    const token = await login('member@example.com')
    const key = idemKey()
    const first = await request(app)
      .post('/api/v1/prior-authorizations')
      .set(auth(token))
      .set('Idempotency-Key', key)
      .send({ ...validPriorAuthorization, procedureCode: 'PROC-200' })
    const second = await request(app)
      .post('/api/v1/prior-authorizations')
      .set(auth(token))
      .set('Idempotency-Key', key)
      .send({ ...validPriorAuthorization, procedureCode: 'PROC-200' })

    expect(first.status).toBe(201)
    expect(second.status).toBe(200)
    expect(second.body.id).toBe(first.body.id)
  })

  it('rejects a duplicate open request for the same procedure and service date', async () => {
    const token = await login('member@example.com')
    const body = { ...validPriorAuthorization, procedureCode: 'PROC-300' }
    const first = await request(app)
      .post('/api/v1/prior-authorizations')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send(body)
    const second = await request(app)
      .post('/api/v1/prior-authorizations')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send(body)

    expect(first.status).toBe(201)
    expect(second.status).toBe(409)
    expect(second.body.error.code).toBe('DUPLICATE_SUBMISSION')
  })

  it('rejects submission against unknown or inactive coverage', async () => {
    const token = await login('member@example.com')

    const missing = await request(app)
      .post('/api/v1/prior-authorizations')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({ ...validPriorAuthorization, coverageId: 'cov_missing', procedureCode: 'PROC-400' })
    expect(missing.status).toBe(404)

    const inactive = await request(app)
      .post('/api/v1/prior-authorizations')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({ ...validPriorAuthorization, coverageId: 'cov_inactive', procedureCode: 'PROC-401' })
    expect(inactive.status).toBe(409)
    expect(inactive.body.error.code).toBe('COVERAGE_NOT_ACTIVE')
  })

  it('rejects service dates outside the coverage period', async () => {
    const token = await login('member@example.com')
    const response = await request(app)
      .post('/api/v1/prior-authorizations')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({
        ...validPriorAuthorization,
        coverageId: 'cov_short_window',
        serviceDate: '2026-07-15',
        procedureCode: 'PROC-500',
      })

    expect(response.status).toBe(422)
    expect(response.body.error.code).toBe('SERVICE_DATE_OUT_OF_COVERAGE')
  })

  it('does not let a member file against another member\'s coverage', async () => {
    const token = await login('member@example.com')
    const response = await request(app)
      .post('/api/v1/prior-authorizations')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({ ...validPriorAuthorization, coverageId: 'cov_other_user', procedureCode: 'PROC-600' })

    expect(response.status).toBe(404)
  })

  it('scopes provider staff submissions to their own organization', async () => {
    const token = await login('provider@example.com')

    const ok = await request(app)
      .post('/api/v1/prior-authorizations')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({ ...validPriorAuthorization, procedureCode: 'PROC-700' })
    expect(ok.status).toBe(201)
    expect(ok.body.providerId).toBe('prv_test_1')

    const foreign = await request(app)
      .post('/api/v1/prior-authorizations')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({
        ...validPriorAuthorization,
        providerId: 'prv_other',
        procedureCode: 'PROC-701',
      })
    expect(foreign.status).toBe(403)
  })

  it('lets members read their own request but hides it from other members', async () => {
    const memberToken = await login('member@example.com')
    const otherToken = await login('other@example.com')
    const created = await request(app)
      .post('/api/v1/prior-authorizations')
      .set(auth(memberToken))
      .set('Idempotency-Key', idemKey())
      .send({ ...validPriorAuthorization, procedureCode: 'PROC-800' })

    const own = await request(app)
      .get(`/api/v1/prior-authorizations/${created.body.id}`)
      .set(auth(memberToken))
    expect(own.status).toBe(200)

    const foreign = await request(app)
      .get(`/api/v1/prior-authorizations/${created.body.id}`)
      .set(auth(otherToken))
    expect(foreign.status).toBe(404)
  })

  it('lists own requests for members and all requests for staff', async () => {
    const memberToken = await login('member@example.com')
    const examinerToken = await login('examiner@example.com')

    const memberList = await request(app)
      .get('/api/v1/prior-authorizations')
      .set(auth(memberToken))
    expect(memberList.status).toBe(200)
    expect(memberList.body.priorAuthorizations.length).toBeGreaterThan(0)
    expect(
      memberList.body.priorAuthorizations.every(
        (pa: { statusHistory: { changedBy: string }[] }) =>
          pa.statusHistory.every((entry) => entry.changedBy === 'usr_member_test'),
      ),
    ).toBe(true)

    const staffList = await request(app)
      .get('/api/v1/prior-authorizations?status=SUBMITTED')
      .set(auth(examinerToken))
    expect(staffList.status).toBe(200)
    expect(staffList.body.priorAuthorizations.length).toBeGreaterThan(0)
  })
})

describe('claim intake', () => {
  it('rejects unauthenticated registration', async () => {
    const response = await request(app)
      .post('/api/v1/claims')
      .set('Idempotency-Key', idemKey())
      .send(validClaim)

    expect(response.status).toBe(401)
  })

  it('creates a claim with reference, status, and history', async () => {
    const token = await login('member@example.com')
    const response = await request(app)
      .post('/api/v1/claims')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({ ...validClaim, claimedAmountPaise: 990001 })

    expect(response.status).toBe(201)
    expect(response.body.reference).toMatch(/^CLM-\d{4}-\d{6}$/)
    expect(response.body.status).toBe('RECEIVED')
    expect(response.body.memberId).toBe('mbr_test_1')
    expect(response.body.statusHistory[0].status).toBe('RECEIVED')
  })

  it('stores the covered member and defaults to the SELF member', async () => {
    const token = await login('member@example.com')
    const explicit = await request(app)
      .post('/api/v1/claims')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({
        ...validClaim,
        claimedAmountPaise: 910001,
        coveredMember: { memberRef: 'self', fullName: 'Forged Name', relationship: 'SELF' },
      })
    const implicit = await request(app)
      .post('/api/v1/claims')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({ ...validClaim, claimedAmountPaise: 910002 })

    expect(explicit.status).toBe(201)
    expect(explicit.body.coveredMember).toEqual({
      memberRef: 'self',
      fullName: 'Test Member',
      relationship: 'SELF',
    })
    expect(implicit.status).toBe(201)
    expect(implicit.body.coveredMember.memberRef).toBe('self')
  })

  it('rejects a covered member that is not on the coverage', async () => {
    const token = await login('member@example.com')
    const response = await request(app)
      .post('/api/v1/claims')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({
        ...validClaim,
        claimedAmountPaise: 910003,
        coveredMember: { memberRef: 'stranger', fullName: 'X', relationship: 'OTHER' },
      })

    expect(response.status).toBe(422)
    expect(response.body.error.code).toBe('INVALID_COVERED_MEMBER')
  })

  it('replays the same Idempotency-Key and rejects duplicates', async () => {
    const token = await login('member@example.com')
    const key = idemKey()
    const body = { ...validClaim, claimedAmountPaise: 770002 }

    const first = await request(app)
      .post('/api/v1/claims')
      .set(auth(token))
      .set('Idempotency-Key', key)
      .send(body)
    const replay = await request(app)
      .post('/api/v1/claims')
      .set(auth(token))
      .set('Idempotency-Key', key)
      .send(body)
    const duplicate = await request(app)
      .post('/api/v1/claims')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send(body)

    expect(first.status).toBe(201)
    expect(replay.status).toBe(200)
    expect(replay.body.id).toBe(first.body.id)
    expect(duplicate.status).toBe(409)
    expect(duplicate.body.error.code).toBe('DUPLICATE_SUBMISSION')
  })

  it('rejects inverted service date ranges and out-of-coverage dates', async () => {
    const token = await login('member@example.com')

    const inverted = await request(app)
      .post('/api/v1/claims')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({
        ...validClaim,
        serviceDateFrom: '2026-06-12',
        serviceDateTo: '2026-06-10',
        claimedAmountPaise: 660003,
      })
    expect(inverted.status).toBe(400)

    const outside = await request(app)
      .post('/api/v1/claims')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({
        ...validClaim,
        coverageId: 'cov_short_window',
        serviceDateFrom: '2026-06-15',
        serviceDateTo: '2026-07-15',
        claimedAmountPaise: 660004,
      })
    expect(outside.status).toBe(422)
    expect(outside.body.error.code).toBe('SERVICE_DATE_OUT_OF_COVERAGE')
  })

  it('validates linked prior authorizations belong to the same member and coverage', async () => {
    const token = await login('member@example.com')

    const pa = await request(app)
      .post('/api/v1/prior-authorizations')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({ ...validPriorAuthorization, procedureCode: 'PROC-900' })

    const linked = await request(app)
      .post('/api/v1/claims')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({
        ...validClaim,
        priorAuthorizationId: pa.body.id,
        claimedAmountPaise: 550005,
      })
    expect(linked.status).toBe(201)
    expect(linked.body.priorAuthorizationId).toBe(pa.body.id)

    const otherPa = await request(app)
      .post('/api/v1/prior-authorizations')
      .set(auth(await login('other@example.com')))
      .set('Idempotency-Key', idemKey())
      .send({
        ...validPriorAuthorization,
        coverageId: 'cov_other_user',
        procedureCode: 'PROC-901',
      })

    const mismatch = await request(app)
      .post('/api/v1/claims')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({
        ...validClaim,
        priorAuthorizationId: otherPa.body.id,
        claimedAmountPaise: 550006,
      })
    expect(mismatch.status).toBe(422)
    expect(mismatch.body.error.code).toBe('PRIOR_AUTHORIZATION_MISMATCH')
  })

  it('scopes provider staff visibility to their organization', async () => {
    const providerToken = await login('provider@example.com')
    const examinerToken = await login('examiner@example.com')

    const providerClaim = await request(app)
      .post('/api/v1/claims')
      .set(auth(providerToken))
      .set('Idempotency-Key', idemKey())
      .send({ ...validClaim, claimedAmountPaise: 440007 })
    expect(providerClaim.status).toBe(201)
    expect(providerClaim.body.providerId).toBe('prv_test_1')

    const memberClaim = await request(app)
      .post('/api/v1/claims')
      .set(auth(await login('member@example.com')))
      .set('Idempotency-Key', idemKey())
      .send({ ...validClaim, claimedAmountPaise: 440008 })

    const providerList = await request(app)
      .get('/api/v1/claims')
      .set(auth(providerToken))
    expect(providerList.status).toBe(200)
    const providerClaimIds = providerList.body.claims.map((claim: { id: string }) => claim.id)
    expect(providerClaimIds).toContain(providerClaim.body.id)
    expect(providerClaimIds).not.toContain(memberClaim.body.id)

    const providerGetForeign = await request(app)
      .get(`/api/v1/claims/${memberClaim.body.id}`)
      .set(auth(providerToken))
    expect(providerGetForeign.status).toBe(404)

    const examinerGet = await request(app)
      .get(`/api/v1/claims/${memberClaim.body.id}`)
      .set(auth(examinerToken))
    expect(examinerGet.status).toBe(200)
  })

  it('writes an outbox event for each accepted intake', async () => {
    const token = await login('member@example.com')
    const claim = await request(app)
      .post('/api/v1/claims')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({ ...validClaim, claimedAmountPaise: 330009 })

    const event = await IntakeEventModel.findOne({ claimId: claim.body.id }).lean()
    expect(event).toBeTruthy()
    expect(event.type).toBe('claims.claim.received')
    expect(event.memberId).toBe('mbr_test_1')
  })
})


describe('review and adjudication', () => {
  let claimSeq = 0
  async function submitClaim(overrides: Record<string, unknown> = {}) {
    claimSeq += 1
    const token = await login('member@example.com')
    const response = await request(app)
      .post('/api/v1/claims')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({
        ...validClaim,
        serviceDateFrom: `2026-07-${String(claimSeq).padStart(2, '0')}`,
        serviceDateTo: `2026-07-${String(claimSeq + 2).padStart(2, '0')}`,
        claimedAmountPaise: 1200000,
        ...overrides,
      })
    expect(response.status).toBe(201)
    return response.body
  }

  async function submitPriorAuthorization(overrides: Record<string, unknown> = {}) {
    const token = await login('member@example.com')
    const response = await request(app)
      .post('/api/v1/prior-authorizations')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({
        ...validPriorAuthorization,
        serviceDate: '2026-07-10',
        procedureCode: `PROC-${idemKey().slice(-6)}`,
        ...overrides,
      })
    expect(response.status).toBe(201)
    return response.body
  }

  it('rejects the review queue for members and unauthenticated callers', async () => {
    const anonymous = await request(app).get('/api/v1/review/queue')
    expect(anonymous.status).toBe(401)

    const memberToken = await login('member@example.com')
    const memberQueue = await request(app).get('/api/v1/review/queue').set(auth(memberToken))
    expect(memberQueue.status).toBe(403)
    expect(memberQueue.body.error.code).toBe('FORBIDDEN')
  })

  it('lists open prior authorizations and claims in the review queue', async () => {
    const claim = await submitClaim()
    const priorAuthorization = await submitPriorAuthorization()

    const examinerToken = await login('examiner@example.com')
    const queue = await request(app).get('/api/v1/review/queue').set(auth(examinerToken))

    expect(queue.status).toBe(200)
    const claimIds = queue.body.claims.map((item: { id: string }) => item.id)
    const paIds = queue.body.priorAuthorizations.map((item: { id: string }) => item.id)
    expect(claimIds).toContain(claim.id)
    expect(paIds).toContain(priorAuthorization.id)
  })

  it('moves a claim through review start and approval with rationale', async () => {
    const claim = await submitClaim()
    const examinerToken = await login('examiner@example.com')

    const earlyDecision = await request(app)
      .post(`/api/v1/claims/${claim.id}/decision`)
      .set(auth(examinerToken))
      .send({ decision: 'APPROVED', rationale: 'Looks fine' })
    expect(earlyDecision.status).toBe(409)
    expect(earlyDecision.body.error.code).toBe('INVALID_STATE')

    const started = await request(app)
      .post(`/api/v1/claims/${claim.id}/review/start`)
      .set(auth(examinerToken))
    expect(started.status).toBe(200)
    expect(started.body.status).toBe('UNDER_REVIEW')
    expect(started.body.statusHistory.at(-1).changedBy).toBe('usr_examiner_test')

    const restart = await request(app)
      .post(`/api/v1/claims/${claim.id}/review/start`)
      .set(auth(examinerToken))
    expect(restart.status).toBe(409)

    const decided = await request(app)
      .post(`/api/v1/claims/${claim.id}/decision`)
      .set(auth(examinerToken))
      .send({ decision: 'APPROVED', rationale: 'Documentation verified against policy' })
    expect(decided.status).toBe(200)
    expect(decided.body.status).toBe('APPROVED')
    expect(decided.body.approvedAmountPaise).toBe(1200000)
    expect(decided.body.statusHistory.at(-1).note).toBe('Documentation verified against policy')

    const event = await IntakeEventModel.findOne({ claimId: claim.id, type: 'claims.claim.decided' }).lean()
    expect(event).toBeTruthy()
  })

  it('supports partial approval only below the claimed amount', async () => {
    const claim = await submitClaim({ claimedAmountPaise: 900000 })
    const examinerToken = await login('examiner@example.com')
    await request(app).post(`/api/v1/claims/${claim.id}/review/start`).set(auth(examinerToken))

    const missing = await request(app)
      .post(`/api/v1/claims/${claim.id}/decision`)
      .set(auth(examinerToken))
      .send({ decision: 'PARTIALLY_APPROVED', rationale: 'Only part is covered' })
    expect(missing.status).toBe(422)
    expect(missing.body.error.code).toBe('INVALID_APPROVED_AMOUNT')

    const tooHigh = await request(app)
      .post(`/api/v1/claims/${claim.id}/decision`)
      .set(auth(examinerToken))
      .send({ decision: 'PARTIALLY_APPROVED', rationale: 'Only part is covered', approvedAmountPaise: 900000 })
    expect(tooHigh.status).toBe(422)

    const decided = await request(app)
      .post(`/api/v1/claims/${claim.id}/decision`)
      .set(auth(examinerToken))
      .send({ decision: 'PARTIALLY_APPROVED', rationale: 'Only part is covered', approvedAmountPaise: 600000 })
    expect(decided.status).toBe(200)
    expect(decided.body.status).toBe('PARTIALLY_APPROVED')
    expect(decided.body.approvedAmountPaise).toBe(600000)
  })

  it('lets an examiner partially approve a claim above the approval limit', async () => {
    // Mirrors the live scenario: claimed amount exceeds CLAIMS_APPROVAL_LIMIT_PAISE
    // (5,000,000 paise in tests), so APPROVED is blocked — but a PARTIALLY_APPROVED
    // decision within the limit must succeed.
    const claim = await submitClaim({
      serviceDateFrom: '2026-11-01',
      serviceDateTo: '2026-11-02',
      claimedAmountPaise: 12_160_000,
    })
    const examinerToken = await login('examiner@example.com')
    await request(app).post(`/api/v1/claims/${claim.id}/review/start`).set(auth(examinerToken))

    const fullApproval = await request(app)
      .post(`/api/v1/claims/${claim.id}/decision`)
      .set(auth(examinerToken))
      .send({ decision: 'APPROVED', rationale: 'Full amount' })
    expect(fullApproval.status).toBe(403)
    expect(fullApproval.body.error.code).toBe('APPROVAL_LIMIT_EXCEEDED')

    const partial = await request(app)
      .post(`/api/v1/claims/${claim.id}/decision`)
      .set(auth(examinerToken))
      .send({
        decision: 'PARTIALLY_APPROVED',
        rationale: 'Approved within reviewer limit',
        approvedAmountPaise: 4_000_000,
      })
    expect(partial.status).toBe(200)
    expect(partial.body.status).toBe('PARTIALLY_APPROVED')
    expect(partial.body.approvedAmountPaise).toBe(4_000_000)
  })

  it('denies a claim and clears the approved amount', async () => {
    const claim = await submitClaim()
    const examinerToken = await login('examiner@example.com')
    await request(app).post(`/api/v1/claims/${claim.id}/review/start`).set(auth(examinerToken))

    const decided = await request(app)
      .post(`/api/v1/claims/${claim.id}/decision`)
      .set(auth(examinerToken))
      .send({ decision: 'DENIED', rationale: 'Service excluded under the policy wording' })
    expect(decided.status).toBe(200)
    expect(decided.body.status).toBe('DENIED')
    expect(decided.body.approvedAmountPaise).toBeNull()
  })

  it('approves and denies prior authorizations with amount checks', async () => {
    const examinerToken = await login('examiner@example.com')

    const approved = await submitPriorAuthorization({ requestedAmountPaise: 400000 })
    await request(app).post(`/api/v1/prior-authorizations/${approved.id}/review/start`).set(auth(examinerToken))

    const overRequested = await request(app)
      .post(`/api/v1/prior-authorizations/${approved.id}/decision`)
      .set(auth(examinerToken))
      .send({ decision: 'APPROVED', rationale: 'Approved', approvedAmountPaise: 500000 })
    expect(overRequested.status).toBe(422)
    expect(overRequested.body.error.code).toBe('APPROVED_AMOUNT_EXCEEDS_REQUEST')

    const decided = await request(app)
      .post(`/api/v1/prior-authorizations/${approved.id}/decision`)
      .set(auth(examinerToken))
      .send({ decision: 'APPROVED', rationale: 'Medically necessary', approvedAmountPaise: 350000 })
    expect(decided.status).toBe(200)
    expect(decided.body.status).toBe('APPROVED')
    expect(decided.body.approvedAmountPaise).toBe(350000)
    expect(decided.body.productId).toBe('prd_fam_10l')
    expect(decided.body.planVersionId).toBe('plv_fam_v1')

    const denied = await submitPriorAuthorization({ requestedAmountPaise: 100000 })
    await request(app).post(`/api/v1/prior-authorizations/${denied.id}/review/start`).set(auth(examinerToken))
    const deniedResult = await request(app)
      .post(`/api/v1/prior-authorizations/${denied.id}/decision`)
      .set(auth(examinerToken))
      .send({ decision: 'DENIED', rationale: 'Duplicate therapy already authorized' })
    expect(deniedResult.status).toBe(200)
    expect(deniedResult.body.status).toBe('DENIED')
  })

  it('enforces separation of duties between submitter and reviewer', async () => {
    const adminToken = await login('admin@example.com')

    const memberStart = await request(app)
      .post(`/api/v1/claims/${(await submitClaim()).id}/review/start`)
      .set(auth(await login('member@example.com')))
    expect(memberStart.status).toBe(403)

    const adminClaim = await request(app)
      .post('/api/v1/claims')
      .set(auth(adminToken))
      .set('Idempotency-Key', idemKey())
      .send({
        ...validClaim,
        serviceDateFrom: '2026-08-01',
        serviceDateTo: '2026-08-02',
        claimedAmountPaise: 700000,
      })
    expect(adminClaim.status).toBe(201)

    const ownReview = await request(app)
      .post(`/api/v1/claims/${adminClaim.body.id}/review/start`)
      .set(auth(adminToken))
    expect(ownReview.status).toBe(403)
    expect(ownReview.body.error.code).toBe('SEPARATION_OF_DUTIES')

    const ownDecision = await request(app)
      .post(`/api/v1/claims/${adminClaim.body.id}/decision`)
      .set(auth(adminToken))
      .send({ decision: 'APPROVED', rationale: 'Self approval attempt' })
    expect(ownDecision.status).toBe(403)
    expect(ownDecision.body.error.code).toBe('SEPARATION_OF_DUTIES')
  })

  it('enforces the examiner approval limit and the plan sum insured', async () => {
    const examinerToken = await login('examiner@example.com')
    const adminToken = await login('admin@example.com')

    const largeClaim = await submitClaim({
      serviceDateFrom: '2026-09-01',
      serviceDateTo: '2026-09-02',
      claimedAmountPaise: 8000000,
    })
    await request(app).post(`/api/v1/claims/${largeClaim.id}/review/start`).set(auth(examinerToken))

    const overLimit = await request(app)
      .post(`/api/v1/claims/${largeClaim.id}/decision`)
      .set(auth(examinerToken))
      .send({ decision: 'APPROVED', rationale: 'Large but valid claim' })
    expect(overLimit.status).toBe(403)
    expect(overLimit.body.error.code).toBe('APPROVAL_LIMIT_EXCEEDED')

    const adminDecision = await request(app)
      .post(`/api/v1/claims/${largeClaim.id}/decision`)
      .set(auth(adminToken))
      .send({ decision: 'APPROVED', rationale: 'Large but valid claim' })
    expect(adminDecision.status).toBe(200)
    expect(adminDecision.body.status).toBe('APPROVED')

    const excessiveClaim = await submitClaim({
      serviceDateFrom: '2026-10-01',
      serviceDateTo: '2026-10-02',
      claimedAmountPaise: 150000000,
    })
    await request(app).post(`/api/v1/claims/${excessiveClaim.id}/review/start`).set(auth(examinerToken))
    const overSumInsured = await request(app)
      .post(`/api/v1/claims/${excessiveClaim.id}/decision`)
      .set(auth(adminToken))
      .send({ decision: 'APPROVED', rationale: 'Attempt to exceed sum insured' })
    expect(overSumInsured.status).toBe(422)
    expect(overSumInsured.body.error.code).toBe('EXCEEDS_SUM_INSURED')
  })

  it('rejects decisions on already-decided requests', async () => {
    const claim = await submitClaim()
    const examinerToken = await login('examiner@example.com')
    await request(app).post(`/api/v1/claims/${claim.id}/review/start`).set(auth(examinerToken))
    await request(app)
      .post(`/api/v1/claims/${claim.id}/decision`)
      .set(auth(examinerToken))
      .send({ decision: 'DENIED', rationale: 'Not covered' })

    const again = await request(app)
      .post(`/api/v1/claims/${claim.id}/decision`)
      .set(auth(examinerToken))
      .send({ decision: 'APPROVED', rationale: 'Changed my mind' })
    expect(again.status).toBe(409)
    expect(again.body.error.code).toBe('INVALID_STATE')
  })
})

describe('plan terms enforcement', () => {
  it('rejects claims and prior authorizations inside the waiting period', async () => {
    const token = await login('member@example.com')

    // cov_active starts 2026-01-01 with a 30-day waiting period.
    const earlyClaim = await request(app)
      .post('/api/v1/claims')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({
        ...validClaim,
        serviceDateFrom: '2026-01-15',
        serviceDateTo: '2026-01-16',
        claimedAmountPaise: 410001,
      })
    expect(earlyClaim.status).toBe(422)
    expect(earlyClaim.body.error.code).toBe('WAITING_PERIOD_NOT_MET')

    const earlyPa = await request(app)
      .post('/api/v1/prior-authorizations')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({
        ...validPriorAuthorization,
        serviceDate: '2026-01-20',
        procedureCode: 'PROC-WP-1',
      })
    expect(earlyPa.status).toBe(422)
    expect(earlyPa.body.error.code).toBe('WAITING_PERIOD_NOT_MET')

    const afterWaiting = await request(app)
      .post('/api/v1/claims')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({
        ...validClaim,
        serviceDateFrom: '2026-02-15',
        serviceDateTo: '2026-02-16',
        claimedAmountPaise: 410002,
      })
    expect(afterWaiting.status).toBe(201)
  })

  it('does not re-apply the waiting period on a renewed coverage', async () => {
    const token = await login('member@example.com')

    // cov_renewed started 2025-12-31 (30-day window would end 2026-01-30),
    // but the chain anchor is cov_prev's 2025-01-01 start — already served.
    const claim = await request(app)
      .post('/api/v1/claims')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({
        coverageId: 'cov_renewed',
        serviceDateFrom: '2026-01-05',
        serviceDateTo: '2026-01-06',
        claimedAmountPaise: 420001,
      })
    expect(claim.status).toBe(201)
  })

  it('splits the approved amount into deductible, copay, and payable', async () => {
    const token = await login('member@example.com')
    const examinerToken = await login('examiner@example.com')

    const claim = await request(app)
      .post('/api/v1/claims')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({
        ...validClaim,
        serviceDateFrom: '2026-07-20',
        serviceDateTo: '2026-07-21',
        claimedAmountPaise: 1000000,
      })
    expect(claim.status).toBe(201)
    expect(claim.body.payableAmountPaise).toBeNull()

    await request(app)
      .post(`/api/v1/claims/${claim.body.id}/review/start`)
      .set(auth(examinerToken))
    const decided = await request(app)
      .post(`/api/v1/claims/${claim.body.id}/decision`)
      .set(auth(examinerToken))
      .send({ decision: 'APPROVED', rationale: 'Verified' })

    expect(decided.status).toBe(200)
    // Product deductible ₹500 = 50000 paise; copay 10% on the remainder.
    expect(decided.body.approvedAmountPaise).toBe(1000000)
    expect(decided.body.deductiblePaise).toBe(50000)
    expect(decided.body.copayPaise).toBe(95000)
    expect(decided.body.payableAmountPaise).toBe(855000)
  })

  it('enforces the aggregate sum insured across decided claims', async () => {
    const token = await login('member@example.com')
    const adminToken = await login('admin@example.com')

    async function bigClaim(day: string) {
      const response = await request(app)
        .post('/api/v1/claims')
        .set(auth(token))
        .set('Idempotency-Key', idemKey())
        .send({
          coverageId: 'cov_agg',
          serviceDateFrom: day,
          serviceDateTo: day,
          claimedAmountPaise: 60000000,
        })
      expect(response.status).toBe(201)
      await request(app)
        .post(`/api/v1/claims/${response.body.id}/review/start`)
        .set(auth(adminToken))
      return response.body.id as string
    }

    const first = await bigClaim('2026-08-10')
    const firstDecision = await request(app)
      .post(`/api/v1/claims/${first}/decision`)
      .set(auth(adminToken))
      .send({ decision: 'APPROVED', rationale: 'First large claim' })
    expect(firstDecision.status).toBe(200)
    expect(firstDecision.body.payableAmountPaise).toBe(53955000)

    // Second claim's payable exceeds the remaining sum insured.
    const second = await bigClaim('2026-08-20')
    const secondDecision = await request(app)
      .post(`/api/v1/claims/${second}/decision`)
      .set(auth(adminToken))
      .send({ decision: 'APPROVED', rationale: 'Second large claim' })
    expect(secondDecision.status).toBe(422)
    expect(secondDecision.body.error.code).toBe('EXCEEDS_SUM_INSURED')
  })
})

describe('intake signals', () => {
  async function submitSignalClaim(overrides: Record<string, unknown> = {}) {
    const token = await login('member@example.com')
    const response = await request(app)
      .post('/api/v1/claims')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({
        coverageId: 'cov_active',
        serviceDateFrom: '2026-11-20',
        serviceDateTo: '2026-11-22',
        claimedAmountPaise: 500000,
        ...overrides,
      })
    expect(response.status).toBe(201)
    return response.body
  }

  function signalTypes(claim: { signals: Array<{ type: string }> }) {
    return claim.signals.map((signal) => signal.type)
  }

  it('raises high-value and missing-prior-authorization signals with provenance', async () => {
    const claim = await submitSignalClaim({
      serviceDateFrom: '2026-08-10',
      serviceDateTo: '2026-08-12',
      claimedAmountPaise: 60000000,
    })

    const types = signalTypes(claim)
    expect(types).toContain('HIGH_VALUE_CLAIM')
    expect(types).toContain('MISSING_PRIOR_AUTHORIZATION')

    const highValue = claim.signals.find((s: { type: string }) => s.type === 'HIGH_VALUE_CLAIM')
    expect(highValue).toMatchObject({
      ruleId: 'claims.intake.high_value_amount',
      ruleVersion: 1,
      confidence: 0.6,
      status: 'OPEN',
    })
    expect(highValue.detail).toContain('INR')
    expect(highValue.raisedAt).toBeTruthy()
  })

  it('does not raise the missing-prior-authorization signal when a PA is linked', async () => {
    const priorAuthorization = await (async () => {
      const token = await login('member@example.com')
      const response = await request(app)
        .post('/api/v1/prior-authorizations')
        .set(auth(token))
        .set('Idempotency-Key', idemKey())
        .send({
          ...validPriorAuthorization,
          serviceDate: '2026-08-15',
          procedureCode: `PROC-SIG-${idemKey().slice(-6)}`,
          requestedAmountPaise: 20000000,
        })
      expect(response.status).toBe(201)
      return response.body
    })()

    const claim = await submitSignalClaim({
      serviceDateFrom: '2026-08-16',
      serviceDateTo: '2026-08-18',
      claimedAmountPaise: 15000000,
      priorAuthorizationId: priorAuthorization.id,
    })

    expect(signalTypes(claim)).not.toContain('MISSING_PRIOR_AUTHORIZATION')
    expect(signalTypes(claim)).not.toContain('HIGH_VALUE_CLAIM')
  })

  it('raises a duplicate-window signal for overlapping service dates', async () => {
    const first = await submitSignalClaim({
      serviceDateFrom: '2026-12-01',
      serviceDateTo: '2026-12-05',
      claimedAmountPaise: 400000,
    })

    const second = await submitSignalClaim({
      serviceDateFrom: '2026-12-03',
      serviceDateTo: '2026-12-08',
      claimedAmountPaise: 500000,
    })

    const types = signalTypes(second)
    expect(types).toContain('DUPLICATE_CLAIM_WINDOW')
    const duplicate = second.signals.find(
      (s: { type: string }) => s.type === 'DUPLICATE_CLAIM_WINDOW',
    )
    expect(duplicate.detail).toContain(first.reference)
  })

  it('surfaces signals on the claim read API and the review queue', async () => {
    const claim = await submitSignalClaim({
      serviceDateFrom: '2026-09-05',
      serviceDateTo: '2026-09-07',
      claimedAmountPaise: 55000000,
    })

    const memberToken = await login('member@example.com')
    const fetched = await request(app).get(`/api/v1/claims/${claim.id}`).set(auth(memberToken))
    expect(fetched.status).toBe(200)
    expect(signalTypes(fetched.body)).toContain('HIGH_VALUE_CLAIM')

    const examinerToken = await login('examiner@example.com')
    const queue = await request(app).get('/api/v1/review/queue').set(auth(examinerToken))
    const queued = queue.body.claims.find((item: { id: string }) => item.id === claim.id)
    expect(queued).toBeTruthy()
    expect(signalTypes(queued)).toContain('HIGH_VALUE_CLAIM')
  })
})

describe('coverage claim summary', () => {
  it('returns plan terms and claims position for the owner', async () => {
    const token = await login('member@example.com')
    const response = await request(app)
      .get('/api/v1/claims/coverages/cov_active/summary')
      .set(auth(token))

    expect(response.status).toBe(200)
    expect(response.body.coverageId).toBe('cov_active')
    expect(response.body.productId).toBe('prd_fam_10l')
    expect(response.body.planVersion).toBe(1)
    expect(response.body.coverageType).toBe('FAMILY_FLOATER')
    expect(response.body.status).toBe('ACTIVE')
    expect(response.body.coverageStart).toBe('2026-01-01')
    expect(response.body.coverageEnd).toBe('2026-12-31')
    expect(response.body.sumInsuredPaise).toBe(100000000)
    expect(response.body.settledPaise).toBeGreaterThanOrEqual(0)
    expect(response.body.remainingSumInsuredPaise).toBe(
      100000000 - response.body.settledPaise,
    )
    expect(response.body.deductiblePaise).toBe(50000)
    expect(response.body.copayPercent).toBe(10)
    expect(response.body.waitingPeriodDays).toBe(30)
    expect(response.body.claimsEligibleFrom).toBe('2026-01-31')
  })

  it('hides another member\'s coverage behind NOT_FOUND', async () => {
    const token = await login('other@example.com')
    const response = await request(app)
      .get('/api/v1/claims/coverages/cov_active/summary')
      .set(auth(token))

    expect(response.status).toBe(404)
  })

  it('returns the summary for staff roles', async () => {
    const token = await login('admin@example.com')
    const response = await request(app)
      .get('/api/v1/claims/coverages/cov_other_user/summary')
      .set(auth(token))

    expect(response.status).toBe(200)
    expect(response.body.coverageId).toBe('cov_other_user')
  })

  it('rejects unauthenticated requests', async () => {
    const response = await request(app).get('/api/v1/claims/coverages/cov_active/summary')
    expect(response.status).toBe(401)
  })
})

describe('coverage open intake', () => {
  it('counts open claims and prior authorizations for the owner', async () => {
    const token = await login('member@example.com')

    const pa = await request(app)
      .post('/api/v1/prior-authorizations')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({ ...validPriorAuthorization, procedureCode: 'PROC-OPEN-INTAKE' })
    expect(pa.status).toBe(201)

    const claim = await request(app)
      .post('/api/v1/claims')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({
        ...validClaim,
        serviceDateFrom: '2026-07-01',
        serviceDateTo: '2026-07-03',
        claimedAmountPaise: 990000,
      })
    expect(claim.status).toBe(201)

    const response = await request(app)
      .get('/api/v1/claims/coverages/cov_active/open-intake')
      .set(auth(token))

    expect(response.status).toBe(200)
    expect(response.body.coverageId).toBe('cov_active')
    expect(response.body.openClaims).toBeGreaterThanOrEqual(1)
    expect(response.body.openPriorAuthorizations).toBeGreaterThanOrEqual(1)
  })

  it('hides another member\'s coverage behind NOT_FOUND', async () => {
    const token = await login('other@example.com')
    const response = await request(app)
      .get('/api/v1/claims/coverages/cov_active/open-intake')
      .set(auth(token))

    expect(response.status).toBe(404)
  })

  it('returns counts for staff roles', async () => {
    const token = await login('admin@example.com')
    const response = await request(app)
      .get('/api/v1/claims/coverages/cov_other_user/open-intake')
      .set(auth(token))

    expect(response.status).toBe(200)
    expect(response.body.coverageId).toBe('cov_other_user')
  })

  it('rejects unauthenticated requests', async () => {
    const response = await request(app).get('/api/v1/claims/coverages/cov_active/open-intake')
    expect(response.status).toBe(401)
  })
})
