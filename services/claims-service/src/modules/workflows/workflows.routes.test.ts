import request from 'supertest'
import { describe, expect, it } from 'vitest'
import type { Principal } from '@ehim/contracts'
import { app } from '../../app.ts'
import { testAccessToken } from '../../test/tokenHelper.ts'
import { stubCoverages } from '../../test/stubDownstreams.ts'

const testPrincipals: Record<string, Principal> = {
  'member@example.com': { subject: 'usr_member_test', roles: ['POLICYHOLDER'], displayName: 'Test Member' },
  'examiner@example.com': { subject: 'usr_examiner_test', roles: ['CLAIMS_ANALYST'], displayName: 'Test Examiner' },
  'admin@example.com': { subject: 'usr_admin_test', roles: ['PLATFORM_ADMIN'], displayName: 'Test Admin' },
}

// Dedicated coverage so claims never overlap the duplicate-signal window.
const baseCoverage = stubCoverages.get('cov_active')
if (baseCoverage) {
  stubCoverages.set('cov_wf', { ...baseCoverage, id: 'cov_wf' })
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
  return `wf-idem-${String(idemCounter).padStart(6, '0')}`
}

async function createClaim(token: string, overrides: Record<string, unknown> = {}) {
  const response = await request(app)
    .post('/api/v1/claims')
    .set(auth(token))
    .set('Idempotency-Key', idemKey())
    .send({
      coverageId: 'cov_wf',
      serviceDateFrom: '2026-07-10',
      diagnosisCodes: ['J06.9'],
      procedureCodes: ['PROC-001'],
      description: 'Inpatient treatment',
      claimedAmountPaise: 20000000,
      ...overrides,
    })
  expect(response.status).toBe(201)
  return response.body as { id: string; reference: string }
}

describe('workflow runs', () => {
  it('rejects unauthenticated access', async () => {
    const list = await request(app).get('/api/v1/workflows/runs')
    expect(list.status).toBe(401)
    const trigger = await request(app).post('/api/v1/workflows/runs').send({ claimId: 'clm_x' })
    expect(trigger.status).toBe(401)
  })

  it('rejects viewers without a workflow role', async () => {
    const memberToken = await login('member@example.com')
    const list = await request(app).get('/api/v1/workflows/runs').set(auth(memberToken))
    expect(list.status).toBe(403)
    const trigger = await request(app)
      .post('/api/v1/workflows/runs')
      .set(auth(memberToken))
      .send({ claimId: 'clm_any' })
    expect(trigger.status).toBe(403)
  })

  it('lists runs for reviewers', async () => {
    const examinerToken = await login('examiner@example.com')
    const response = await request(app)
      .get('/api/v1/workflows/runs')
      .set(auth(examinerToken))
      .query({ limit: 10 })
    expect(response.status).toBe(200)
    expect(Array.isArray(response.body.runs)).toBe(true)
  })

  it('returns 404 when triggering against a missing claim', async () => {
    const examinerToken = await login('examiner@example.com')
    const response = await request(app)
      .post('/api/v1/workflows/runs')
      .set(auth(examinerToken))
      .send({ claimId: 'clm_missing' })
    expect(response.status).toBe(404)
  })

  it('returns 404 for an unknown workflow id', async () => {
    const examinerToken = await login('examiner@example.com')
    const claim = await createClaim(await login('member@example.com'), {
      claimedAmountPaise: 100000,
    })
    const response = await request(app)
      .post('/api/v1/workflows/runs')
      .set(auth(examinerToken))
      .send({ claimId: claim.id, workflowId: 'no.such.workflow' })
    expect(response.status).toBe(404)
  })

  it('executes the intake pipeline end-to-end on a flagged claim', async () => {
    const memberToken = await login('member@example.com')
    const examinerToken = await login('examiner@example.com')
    // 20,000,000 paise exceeds both the high-value (50,000,000 is higher, so
    // use an amount above it) — pick amount above high-value threshold and
    // above PA threshold with no PA linked → two deterministic signals.
    const claim = await createClaim(memberToken, {
      claimedAmountPaise: 60_000_000,
      serviceDateFrom: '2026-08-01',
    })

    const response = await request(app)
      .post('/api/v1/workflows/runs')
      .set(auth(examinerToken))
      .send({ claimId: claim.id })
    expect(response.status).toBe(200)

    const run = response.body.run as {
      status: string
      trigger: string
      workflowId: string
      subjectType: string
      claimId: string
      steps: { stepId: string; status: string; summary: string | null }[]
    }
    expect(run.status).toBe('COMPLETED')
    expect(run.trigger).toBe('MANUAL')
    expect(run.workflowId).toBe('claims.intake_pipeline')
    expect(run.subjectType).toBe('CLAIM')
    expect(run.claimId).toBe(claim.id)

    const byStep = new Map(run.steps.map((step) => [step.stepId, step]))
    expect(byStep.get('collect_context')?.status).toBe('SUCCEEDED')
    // Auto-adjudication is disabled in the test env → step skips cleanly.
    expect(byStep.get('adjudicate')?.status).toBe('SKIPPED')
    expect(byStep.get('gemini_triage')?.status).toBe('SUCCEEDED')
    // Two deterministic signals → deterministic triage opens an investigation.
    expect(byStep.get('open_investigation')?.status).toBe('SUCCEEDED')
    expect(byStep.get('open_investigation')?.summary).toContain('Investigation')
  })

  it('re-running the pipeline does not duplicate the investigation', async () => {
    const memberToken = await login('member@example.com')
    const examinerToken = await login('examiner@example.com')
    const claim = await createClaim(memberToken, {
      claimedAmountPaise: 60_000_000,
      serviceDateFrom: '2026-09-01',
    })

    for (let i = 0; i < 2; i += 1) {
      const response = await request(app)
        .post('/api/v1/workflows/runs')
        .set(auth(examinerToken))
        .send({ claimId: claim.id })
      expect(response.status).toBe(200)
    }

    const runs = await request(app)
      .get('/api/v1/workflows/runs')
      .set(auth(examinerToken))
      .query({ claimId: claim.id })
    expect(runs.status).toBe(200)
    // Registration may also fire an EVENT-triggered run when the workflow
    // engine is enabled in the environment; count only the manual triggers.
    const manualRuns = (runs.body.runs as { trigger: string }[]).filter(
      (run) => run.trigger === 'MANUAL',
    )
    expect(manualRuns).toHaveLength(2)

    const investigations = await request(app)
      .get('/api/v1/investigations')
      .set(auth(examinerToken))
      .query({ subjectType: 'CLAIM', subjectId: claim.id })
    expect(investigations.status).toBe(200)
    expect(investigations.body.investigations).toHaveLength(1)
  })
})
