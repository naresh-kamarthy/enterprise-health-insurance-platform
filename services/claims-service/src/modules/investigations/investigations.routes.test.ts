import request from 'supertest'
import { describe, expect, it } from 'vitest'
import type { Principal } from '@ehim/contracts'
import { app } from '../../app.ts'
import { env } from '../../config/env.ts'
import { testAccessToken } from '../../test/tokenHelper.ts'

const testPrincipals: Record<string, Principal> = {
  'member@example.com': { subject: 'usr_member_test', roles: ['POLICYHOLDER'], displayName: 'Test Member' },
  'examiner@example.com': { subject: 'usr_examiner_test', roles: ['CLAIMS_ANALYST'], displayName: 'Test Examiner' },
  'investigator@example.com': {
    subject: 'usr_investigator_test',
    roles: ['CLAIMS_ANALYST'],
    displayName: 'Test Investigator',
  },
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
  return `inv-idem-${String(idemCounter).padStart(6, '0')}`
}

async function createClaim(token: string, amountPaise: number) {
  const response = await request(app)
    .post('/api/v1/claims')
    .set(auth(token))
    .set('Idempotency-Key', idemKey())
    .send({
      coverageId: 'cov_active',
      serviceDateFrom: '2026-06-10',
      claimedAmountPaise: amountPaise,
    })
  if (response.status !== 201) throw new Error(`claim setup failed: ${response.status}`)
  return response.body.id as string
}

async function createInvestigation(
  token: string,
  subjectId: string,
  subjectType = 'CLAIM',
  key = idemKey(),
) {
  return request(app)
    .post('/api/v1/investigations')
    .set(auth(token))
    .set('Idempotency-Key', key)
    .send({ subjectType, subjectId })
}

describe('claims investigation workflow', () => {
  it('rejects unauthenticated and member access', async () => {
    const anonymous = await request(app)
      .post('/api/v1/investigations')
      .set('Idempotency-Key', idemKey())
      .send({ subjectType: 'CLAIM', subjectId: 'clm_x' })
    expect(anonymous.status).toBe(401)

    const memberToken = await login('member@example.com')
    const claimId = await createClaim(memberToken, 300001)

    const created = await createInvestigation(memberToken, claimId)
    expect(created.status).toBe(403)

    const listed = await request(app)
      .get('/api/v1/investigations')
      .set(auth(memberToken))
    expect(listed.status).toBe(403)
  })

  it('runs the full investigation lifecycle with idempotent creation', async () => {
    const memberToken = await login('member@example.com')
    const examinerToken = await login('examiner@example.com')
    const investigatorToken = await login('investigator@example.com')
    const claimId = await createClaim(memberToken, 300002)

    const createKey = idemKey()
    const first = await createInvestigation(examinerToken, claimId, 'CLAIM', createKey)
    expect(first.status).toBe(201)
    expect(first.body.status).toBe('OPEN')
    expect(first.body.reference).toMatch(/^INV-\d{4}-\d{6}$/)
    expect(first.body.subjectType).toBe('CLAIM')
    expect(first.body.subjectId).toBe(claimId)
    expect(first.body.findings).toEqual([])
    expect(first.body.recommendation).toBe('NONE')

    // Duplicate open investigation for the same subject is rejected.
    const duplicate = await createInvestigation(investigatorToken, claimId)
    expect(duplicate.status).toBe(409)
    expect(duplicate.body.error.code).toBe('DUPLICATE_INVESTIGATION')

    // Idempotent replay with the same key returns the same investigation.
    const replay = await createInvestigation(examinerToken, claimId, 'CLAIM', createKey)
    expect(replay.status).toBe(200)
    expect(replay.body.id).toBe(first.body.id)

    const investigationId = first.body.id as string

    // Findings require the investigation to be started first.
    const earlyFinding = await request(app)
      .post(`/api/v1/investigations/${investigationId}/findings`)
      .set(auth(investigatorToken))
      .send({ note: 'Premature finding' })
    expect(earlyFinding.status).toBe(409)
    expect(earlyFinding.body.error.code).toBe('NOT_STARTED')

    const started = await request(app)
      .post(`/api/v1/investigations/${investigationId}/start`)
      .set(auth(investigatorToken))
    expect(started.status).toBe(200)
    expect(started.body.status).toBe('IN_PROGRESS')
    expect(started.body.assignedTo).toBe('usr_investigator_test')

    // A second start by another investigator is rejected.
    const secondStart = await request(app)
      .post(`/api/v1/investigations/${investigationId}/start`)
      .set(auth(examinerToken))
    expect(secondStart.status).toBe(409)
    expect(secondStart.body.error.code).toBe('ALREADY_ASSIGNED')

    const finding = await request(app)
      .post(`/api/v1/investigations/${investigationId}/findings`)
      .set(auth(investigatorToken))
      .send({ note: 'Documentation appears consistent with the claim' })
    expect(finding.status).toBe(200)
    expect(finding.body.status).toBe('FINDINGS_RECORDED')
    expect(finding.body.findings).toHaveLength(1)
    expect(finding.body.findings[0].authorId).toBe('usr_investigator_test')

    const recommendation = await request(app)
      .post(`/api/v1/investigations/${investigationId}/recommendation`)
      .set(auth(investigatorToken))
      .send({ recommendation: 'CLEARED', note: 'No adverse findings' })
    expect(recommendation.status).toBe(200)
    expect(recommendation.body.recommendation).toBe('CLEARED')

    const closed = await request(app)
      .post(`/api/v1/investigations/${investigationId}/close`)
      .set(auth(investigatorToken))
      .send({ outcome: 'CLEARED', note: 'Investigation complete' })
    expect(closed.status).toBe(200)
    expect(closed.body.status).toBe('CLOSED')
    expect(closed.body.outcome).toBe('CLEARED')
    expect(closed.body.statusHistory.length).toBeGreaterThanOrEqual(4)

    // Closed investigations reject further mutation.
    const lateFinding = await request(app)
      .post(`/api/v1/investigations/${investigationId}/findings`)
      .set(auth(investigatorToken))
      .send({ note: 'Too late' })
    expect(lateFinding.status).toBe(409)
  })

  it('lists investigations with filters for staff roles', async () => {
    const memberToken = await login('member@example.com')
    const examinerToken = await login('examiner@example.com')
    const claimId = await createClaim(memberToken, 300003)
    const created = await createInvestigation(examinerToken, claimId)
    expect(created.status).toBe(201)

    const bySubject = await request(app)
      .get(`/api/v1/investigations?subjectType=CLAIM&subjectId=${claimId}`)
      .set(auth(examinerToken))
    expect(bySubject.status).toBe(200)
    expect(bySubject.body.investigations).toHaveLength(1)
    expect(bySubject.body.investigations[0].id).toBe(created.body.id)

    const byStatus = await request(app)
      .get('/api/v1/investigations?status=OPEN')
      .set(auth(examinerToken))
    expect(byStatus.status).toBe(200)
    expect(byStatus.body.investigations.some((i: { id: string }) => i.id === created.body.id)).toBe(true)

    const detail = await request(app)
      .get(`/api/v1/investigations/${created.body.id}`)
      .set(auth(examinerToken))
    expect(detail.status).toBe(200)
    expect(detail.body.reference).toBe(created.body.reference)

    const missing = await request(app)
      .get('/api/v1/investigations/inv_missing')
      .set(auth(examinerToken))
    expect(missing.status).toBe(404)
  })

  it('rejects investigations for unknown subjects', async () => {
    const examinerToken = await login('examiner@example.com')
    const response = await createInvestigation(examinerToken, 'clm_missing')
    expect(response.status).toBe(404)
  })

  it('re-runs the claim workflow after a signal disposition clears the block', async () => {
    const originalEngine = env.CLAIMS_WORKFLOW_ENGINE_ENABLED
    const originalAdjudication = env.CLAIMS_AUTO_ADJUDICATION_ENABLED
    env.CLAIMS_WORKFLOW_ENGINE_ENABLED = true
    env.CLAIMS_AUTO_ADJUDICATION_ENABLED = true
    try {
      const memberToken = await login('member@example.com')
      const examinerToken = await login('examiner@example.com')

      // First claim establishes the member's service-date footprint.
      await createClaim(memberToken, 1_000_000)
      // Second overlapping claim (different amount — an identical one would be
      // rejected as DUPLICATE_SUBMISSION) raises DUPLICATE_CLAIM_WINDOW.
      const flaggedClaimId = await createClaim(memberToken, 1_100_000)

      // Wait for the registration workflow run to settle the claim state.
      await new Promise((resolve) => setTimeout(resolve, 1500))

      const claimResponse = await request(app)
        .get(`/api/v1/claims/${flaggedClaimId}`)
        .set(auth(examinerToken))
      expect(claimResponse.status).toBe(200)
      const openSignal = claimResponse.body.signals.find(
        (signal: { status: string }) => signal.status === 'OPEN',
      )
      expect(openSignal).toBeDefined()

      // Disposition the signal through an investigation finding.
      const created = await createInvestigation(examinerToken, flaggedClaimId)
      expect(created.status).toBe(201)
      const investigationId = created.body.id as string
      await request(app)
        .post(`/api/v1/investigations/${investigationId}/start`)
        .set(auth(examinerToken))
      const finding = await request(app)
        .post(`/api/v1/investigations/${investigationId}/findings`)
        .set(auth(examinerToken))
        .send({
          note: 'Duplicate confirmed as legitimate recurring treatment',
          signalId: openSignal.id,
          signalDisposition: 'DISMISSED',
        })
      expect(finding.status).toBe(200)

      // The signal disposition triggers a fire-and-forget workflow re-run;
      // poll until the adjudicate step applies a decision.
      let finalStatus = ''
      for (let attempt = 0; attempt < 40; attempt += 1) {
        const claim = await request(app)
          .get(`/api/v1/claims/${flaggedClaimId}`)
          .set(auth(examinerToken))
        finalStatus = claim.body.status
        if (finalStatus === 'APPROVED' || finalStatus === 'PARTIALLY_APPROVED') break
        await new Promise((resolve) => setTimeout(resolve, 500))
      }
      expect(finalStatus).toBe('APPROVED')

      // A second EVENT-triggered run exists beyond the registration one.
      const runs = await request(app)
        .get(`/api/v1/workflows/runs?claimId=${flaggedClaimId}`)
        .set(auth(examinerToken))
      expect(runs.status).toBe(200)
      const eventRuns = runs.body.runs.filter(
        (run: { trigger: string }) => run.trigger === 'EVENT',
      )
      expect(eventRuns.length).toBeGreaterThanOrEqual(2)
      const latest = eventRuns[eventRuns.length - 1]
      const adjudicateStep = latest.steps.find(
        (step: { stepId: string }) => step.stepId === 'adjudicate',
      )
      expect(adjudicateStep.detail?.['applied']).toBe(true)
    } finally {
      env.CLAIMS_WORKFLOW_ENGINE_ENABLED = originalEngine
      env.CLAIMS_AUTO_ADJUDICATION_ENABLED = originalAdjudication
    }
  })
})
