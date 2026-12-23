import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import type { PlatformEventEnvelope, Principal } from '@ehim/contracts'
import { app } from '../../app.ts'
import { testAccessToken } from '../../test/tokenHelper.ts'
import { applyPlatformEvent } from './finance.consumer.ts'
import { financeRepository } from './finance.container.ts'

const finance: Principal = { subject: 'usr_finance', roles: ['PLATFORM_ADMIN'], displayName: 'Finance' }
const compliance: Principal = { subject: 'usr_compliance', roles: ['PLATFORM_ADMIN'], displayName: 'Compliance' }
const member: Principal = { subject: 'usr_member', roles: ['POLICYHOLDER'], displayName: 'Member' }
const agent: Principal = { subject: 'usr_agent_test', roles: ['AGENT'], displayName: 'Test Agent' }

function auth(principal: Principal) {
  return testAccessToken(principal).then((token) => ({ Authorization: `Bearer ${token}` }))
}

const OCCURRED = '2026-03-10T10:00:00.000Z'
const REPORT_FROM = '2026-03-01T00:00:00.000Z'
const REPORT_TO = '2026-04-01T00:00:00.000Z'

let seq = 0
function nextId(prefix: string) {
  seq += 1
  return `${prefix}_${randomUUID().slice(0, 8)}_${seq}`
}

function envelope(
  type: string,
  payload: Record<string, unknown>,
  overrides: Partial<PlatformEventEnvelope> = {},
): PlatformEventEnvelope {
  return {
    eventId: `evt_${randomUUID()}`,
    type,
    version: 1,
    occurredAt: OCCURRED,
    aggregateId: null,
    memberId: null,
    coverageId: null,
    payload,
    ...overrides,
  }
}

async function createRule(
  principal: Principal,
  body: Record<string, unknown>,
) {
  const headers = await auth(principal)
  return request(app).post('/api/v1/finance/commission-rules').set(headers).send(body)
}

async function activateRule(principal: Principal, id: string) {
  const headers = await auth(principal)
  return request(app).post(`/api/v1/finance/commission-rules/${id}/activate`).set(headers)
}

async function getReport(
  principal: Principal,
  report: string,
  query: Record<string, string>,
) {
  const headers = await auth(principal)
  return request(app).get(`/api/v1/finance/reports/${report}`).set(headers).query(query)
}

describe('finance commission rules', () => {
  it('requires authentication and finance roles', async () => {
    const unauthenticated = await request(app).get('/api/v1/finance/commission-rules')
    expect(unauthenticated.status).toBe(401)

    const memberList = await request(app)
      .get('/api/v1/finance/commission-rules')
      .set(await auth(member))
    expect(memberList.status).toBe(403)

    const memberCreate = await createRule(member, {
      code: 'AGENT_PREMIUM',
      eventType: 'coverage.enrollment.activated',
      rateBps: 500,
      effectiveFrom: '2026-01-01T00:00:00.000Z',
    })
    expect(memberCreate.status).toBe(403)
  })

  it('versions rules per code and activates with retire-on-replace', async () => {
    const first = await createRule(finance, {
      code: `COMM_${nextId('c')}`,
      eventType: 'coverage.enrollment.activated',
      rateBps: 500,
      effectiveFrom: '2026-01-01T00:00:00.000Z',
    })
    expect(first.status).toBe(201)
    expect(first.body.rule.version).toBe(1)
    expect(first.body.rule.status).toBe('DRAFT')

    const second = await createRule(finance, {
      code: first.body.rule.code,
      eventType: 'coverage.enrollment.activated',
      rateBps: 700,
      effectiveFrom: '2026-01-01T00:00:00.000Z',
    })
    expect(second.status).toBe(201)
    expect(second.body.rule.version).toBe(2)

    const activated = await activateRule(finance, second.body.rule.id)
    expect(activated.status).toBe(200)
    expect(activated.body.rule.status).toBe('ACTIVE')

    const activatedFirst = await activateRule(finance, first.body.rule.id)
    expect(activatedFirst.status).toBe(200)

    const rules = await request(app)
      .get(`/api/v1/finance/commission-rules?code=${first.body.rule.code}`)
      .set(await auth(compliance))
    expect(rules.status).toBe(200)
    const byId = Object.fromEntries(rules.body.rules.map((r: any) => [r.id, r]))
    expect(byId[first.body.rule.id].status).toBe('ACTIVE')
    expect(byId[second.body.rule.id].status).toBe('RETIRED')

    const unknownType = await createRule(finance, {
      code: `BAD_${nextId('c')}`,
      eventType: 'coverage.not.a.real.event',
      rateBps: 100,
      effectiveFrom: '2026-01-01T00:00:00.000Z',
    })
    expect(unknownType.status).toBe(400)

    // Registered but non-commissionable events (e.g. cancellation) are rejected.
    const cancelledType = await createRule(finance, {
      code: `CANCEL_${nextId('c')}`,
      eventType: 'coverage.policy.cancelled',
      rateBps: 100,
      effectiveFrom: '2026-01-01T00:00:00.000Z',
    })
    expect(cancelledType.status).toBe(400)
  })

  it('rejects inverted effective windows', async () => {
    const response = await createRule(finance, {
      code: `WINDOW_${nextId('c')}`,
      eventType: 'coverage.enrollment.activated',
      rateBps: 100,
      effectiveFrom: '2026-06-01T00:00:00.000Z',
      effectiveTo: '2026-01-01T00:00:00.000Z',
    })
    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('VALIDATION_ERROR')
    expect(response.body.error.message).toContain('effectiveTo')
  })

  it('handles rule activation and retirement edge cases', async () => {
    const headers = await auth(finance)

    const missingActivate = await request(app)
      .post('/api/v1/finance/commission-rules/rul_missing/activate')
      .set(headers)
    expect(missingActivate.status).toBe(404)

    const missingRetire = await request(app)
      .post('/api/v1/finance/commission-rules/rul_missing/retire')
      .set(headers)
    expect(missingRetire.status).toBe(404)

    const memberRetire = await request(app)
      .post('/api/v1/finance/commission-rules/rul_missing/retire')
      .set(await auth(member))
    expect(memberRetire.status).toBe(403)

    // DRAFT rules cannot be retired; ACTIVE rules retire cleanly and a
    // second retire is an invalid transition.
    const draft = await createRule(finance, {
      code: `RETIRE_${nextId('c')}`,
      eventType: 'coverage.enrollment.activated',
      rateBps: 100,
      effectiveFrom: '2026-01-01T00:00:00.000Z',
    })
    expect(draft.status).toBe(201)

    const draftRetire = await request(app)
      .post(`/api/v1/finance/commission-rules/${draft.body.rule.id}/retire`)
      .set(headers)
    expect(draftRetire.status).toBe(409)
    expect(draftRetire.body.error.code).toBe('INVALID_STATE')

    const activatedDraft = await activateRule(finance, draft.body.rule.id)
    expect(activatedDraft.status).toBe(200)

    const retired = await request(app)
      .post(`/api/v1/finance/commission-rules/${draft.body.rule.id}/retire`)
      .set(headers)
    expect(retired.status).toBe(200)
    expect(retired.body.rule.status).toBe('RETIRED')

    const again = await request(app)
      .post(`/api/v1/finance/commission-rules/${draft.body.rule.id}/retire`)
      .set(headers)
    expect(again.status).toBe(409)
    expect(again.body.error.code).toBe('INVALID_STATE')

    // Activating an already-ACTIVE rule is an invalid transition.
    const active = await createRule(finance, {
      code: `ACTIVE_${nextId('c')}`,
      eventType: 'coverage.enrollment.activated',
      rateBps: 100,
      effectiveFrom: '2026-01-01T00:00:00.000Z',
    })
    expect(active.status).toBe(201)
    const activated = await activateRule(finance, active.body.rule.id)
    expect(activated.status).toBe(200)

    const reactivated = await activateRule(finance, active.body.rule.id)
    expect(reactivated.status).toBe(409)
    expect(reactivated.body.error.code).toBe('INVALID_STATE')
  })
})

describe('finance commission accrual', () => {
  it('accrues ledger entries from coverage activation events, deduped by source', async () => {
    const code = `COVCOMM_${nextId('c')}`
    const created = await createRule(finance, {
      code,
      eventType: 'coverage.enrollment.activated',
      rateBps: 500,
      effectiveFrom: '2026-01-01T00:00:00.000Z',
    })
    expect(created.status).toBe(201)
    await activateRule(finance, created.body.rule.id)

    const coverageId = nextId('cov')
    const memberId = nextId('mbr')
    const event = envelope(
      'coverage.enrollment.activated',
      {
        coverageId,
        memberId,
        productId: 'prod_health_basic',
        totalPremiumPaise: 120000,
      },
      { aggregateId: coverageId, memberId, coverageId },
    )
    await applyPlatformEvent(financeRepository, event)
    // Replayed event must not double-accrue.
    await applyPlatformEvent(financeRepository, event)

    const ledger = await request(app)
      .get(`/api/v1/finance/commissions?ruleId=${created.body.rule.id}`)
      .set(await auth(compliance))
    expect(ledger.status).toBe(200)
    expect(ledger.body.entries).toHaveLength(1)
    const entry = ledger.body.entries[0]
    expect(entry.amountPaise).toBe(6000)
    expect(entry.basisAmountPaise).toBe(120000)
    expect(entry.rateBps).toBe(500)
    expect(entry.sourceType).toBe('COVERAGE_ENROLLMENT')
    expect(entry.sourceId).toBe(coverageId)
    expect(entry.ruleVersion).toBe(1)
    expect(entry.status).toBe('ACCRUED')
  })

  it('scopes the commission ledger to the calling agent', async () => {
    const code = `AGENTCOMM_${nextId('c')}`
    const created = await createRule(finance, {
      code,
      eventType: 'coverage.enrollment.activated',
      rateBps: 500,
      effectiveFrom: '2026-01-01T00:00:00.000Z',
    })
    expect(created.status).toBe(201)
    await activateRule(finance, created.body.rule.id)

    const ownCoverage = nextId('cov')
    const ownMember = nextId('mbr')
    const otherCoverage = nextId('cov')
    const otherMember = nextId('mbr')
    await applyPlatformEvent(
      financeRepository,
      envelope(
        'coverage.enrollment.activated',
        {
          coverageId: ownCoverage,
          memberId: ownMember,
          productId: 'prod_health_basic',
          agentId: 'agt_test_1',
          totalPremiumPaise: 100000,
        },
        { aggregateId: ownCoverage, memberId: ownMember, coverageId: ownCoverage },
      ),
    )
    await applyPlatformEvent(
      financeRepository,
      envelope(
        'coverage.enrollment.activated',
        {
          coverageId: otherCoverage,
          memberId: otherMember,
          productId: 'prod_health_basic',
          agentId: 'agt_other',
          totalPremiumPaise: 200000,
        },
        { aggregateId: otherCoverage, memberId: otherMember, coverageId: otherCoverage },
      ),
    )

    // The agent sees only their own entries plus accrued/paid totals.
    // Scoped to this test's rule so entries accrued under rules created by
    // earlier tests don't leak into the assertion.
    const agentLedger = await request(app)
      .get(`/api/v1/finance/commissions?ruleId=${created.body.rule.id}`)
      .set(await auth(agent))
    expect(agentLedger.status).toBe(200)
    expect(agentLedger.body.entries).toHaveLength(1)
    expect(agentLedger.body.entries[0].agentId).toBe('agt_test_1')
    expect(agentLedger.body.entries[0].amountPaise).toBe(5000)
    expect(agentLedger.body.summary.accruedPaise).toBe(5000)
    expect(agentLedger.body.summary.paidPaise).toBe(0)

    // Policyholders remain forbidden.
    const memberLedger = await request(app)
      .get('/api/v1/finance/commissions')
      .set(await auth(member))
    expect(memberLedger.status).toBe(403)
  })

  it('returns an empty ledger for agents without an agent profile', async () => {
    // The agent stub only knows usr_agent_test; this subject resolves to 404.
    const unknownAgent: Principal = {
      subject: 'usr_agent_unknown',
      roles: ['AGENT'],
      displayName: 'Unknown Agent',
    }
    const response = await request(app)
      .get('/api/v1/finance/commissions')
      .set(await auth(unknownAgent))
    expect(response.status).toBe(200)
    expect(response.body.entries).toEqual([])
    expect(response.body.summary).toEqual({ accruedPaise: 0, paidPaise: 0, voidPaise: 0 })
  })

  it('rejects invalid commission query parameters', async () => {
    const badStatus = await request(app)
      .get('/api/v1/finance/commissions?status=BOGUS')
      .set(await auth(compliance))
    expect(badStatus.status).toBe(400)

    const badRules = await request(app)
      .get('/api/v1/finance/commission-rules?status=BOGUS')
      .set(await auth(compliance))
    expect(badRules.status).toBe(400)
  })
})

describe('finance reports', () => {
  it('rejects unauthenticated, member, and invalid queries', async () => {
    const query = { from: REPORT_FROM, to: REPORT_TO, groupBy: 'month' }
    const unauthenticated = await request(app).get('/api/v1/finance/reports/coverage').query(query)
    expect(unauthenticated.status).toBe(401)

    const memberReport = await getReport(member, 'coverage', query)
    expect(memberReport.status).toBe(403)

    const badRange = await getReport(finance, 'coverage', {
      from: REPORT_TO,
      to: REPORT_FROM,
      groupBy: 'month',
    })
    expect(badRange.status).toBe(400)

    const tooWide = await getReport(finance, 'coverage', {
      from: '2024-01-01T00:00:00.000Z',
      to: '2026-01-01T00:00:00.000Z',
      groupBy: 'month',
    })
    expect(tooWide.status).toBe(400)
  })

  it('aggregates coverage and claims facts with reproducible filters', async () => {
    const coverageId = nextId('cov')
    const memberId = nextId('mbr')
    await applyPlatformEvent(
      financeRepository,
      envelope('coverage.enrollment.activated', {
        coverageId,
        memberId,
        productId: 'prod_health_basic',
        totalPremiumPaise: 240000,
      }),
    )

    const claimId = nextId('clm')
    await applyPlatformEvent(
      financeRepository,
      envelope('claims.claim.received', {
        memberId,
        coverageId,
        claimId,
        status: 'RECEIVED',
        claimedAmountPaise: 80000,
      }),
    )
    await applyPlatformEvent(
      financeRepository,
      envelope('claims.claim.decided', {
        memberId,
        coverageId,
        claimId,
        status: 'PARTIALLY_APPROVED',
        approvedAmountPaise: 50000,
      }),
    )

    const query = { from: REPORT_FROM, to: REPORT_TO, groupBy: 'month' }

    const coverageReport = await getReport(finance, 'coverage', query)
    expect(coverageReport.status).toBe(200)
    expect(coverageReport.body.rows).toEqual([
      { key: '2026-03', count: expect.any(Number), totalPaise: null },
    ])

    const claimsByStatus = await getReport(finance, 'claims', {
      from: REPORT_FROM,
      to: REPORT_TO,
      groupBy: 'status',
    })
    expect(claimsByStatus.status).toBe(200)
    const approved = claimsByStatus.body.rows.find((r: any) => r.key === 'PARTIALLY_APPROVED')
    expect(approved).toBeDefined()
    expect(approved.totalPaise).toBe(50000)

    // Time boundary: a range before the events yields no rows.
    const empty = await getReport(finance, 'claims', {
      from: '2026-01-01T00:00:00.000Z',
      to: '2026-02-01T00:00:00.000Z',
      groupBy: 'status',
    })
    expect(empty.status).toBe(200)
    expect(empty.body.rows).toHaveLength(0)

    const badGroupBy = await getReport(finance, 'coverage', {
      from: REPORT_FROM,
      to: REPORT_TO,
      groupBy: 'kind',
    })
    expect(badGroupBy.status).toBe(400)
  })

  it('serves the payments and commissions report types', async () => {
    const query = { from: REPORT_FROM, to: REPORT_TO }

    const payments = await getReport(finance, 'payments', { ...query, groupBy: 'agent' })
    expect(payments.status).toBe(200)
    expect(payments.body.report).toBe('payments')

    const commissions = await getReport(finance, 'commissions', { ...query, groupBy: 'type' })
    expect(commissions.status).toBe(200)
    expect(commissions.body.report).toBe('commissions')

    // 'kind' is not a valid grouping for the payments report.
    const badGroupBy = await getReport(finance, 'payments', { ...query, groupBy: 'kind' })
    expect(badGroupBy.status).toBe(400)
  })

  it('rejects unknown report types', async () => {
    const query = { from: REPORT_FROM, to: REPORT_TO, groupBy: 'month' }

    const get = await request(app)
      .get('/api/v1/finance/reports/bogus')
      .query(query)
      .set(await auth(finance))
    expect(get.status).toBe(404)

    const post = await request(app)
      .post('/api/v1/finance/reports/bogus/export')
      .set(await auth(finance))
      .send(query)
    expect(post.status).toBe(404)
  })

  it('rejects invalid export request bodies', async () => {
    const response = await request(app)
      .post('/api/v1/finance/reports/coverage/export')
      .set(await auth(finance))
      .send({ from: 'not-a-date', to: REPORT_TO })
    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('VALIDATION_ERROR')
  })
})

describe('finance report exports', () => {
  it('writes an export audit record and lists it for compliance', async () => {
    const headers = await auth(finance)
    const exported = await request(app)
      .post('/api/v1/finance/reports/coverage/export')
      .set(headers)
      .send({ from: REPORT_FROM, to: REPORT_TO, groupBy: 'product' })
    expect(exported.status).toBe(200)
    expect(exported.body.export.report).toBe('coverage')
    expect(exported.body.export.rowCount).toBeGreaterThan(0)
    expect(exported.body.export.exportedBy).toBe('usr_finance')
    expect(exported.body.csv).toContain('key,count,totalPaise')
    expect(exported.body.csv).toContain('prod_health_basic')

    const memberExport = await request(app)
      .post('/api/v1/finance/reports/coverage/export')
      .set(await auth(member))
      .send({ from: REPORT_FROM, to: REPORT_TO, groupBy: 'product' })
    expect(memberExport.status).toBe(403)

    const exports = await request(app)
      .get('/api/v1/finance/reports/exports')
      .set(await auth(compliance))
    expect(exports.status).toBe(200)
    expect(exports.body.exports.length).toBeGreaterThanOrEqual(1)
    expect(exports.body.exports[0].exportedBy).toBe('usr_finance')
  })
})
