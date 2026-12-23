import request from 'supertest'
import { describe, expect, it } from 'vitest'
import type { Principal } from '@ehim/contracts'
import { app } from '../../app.ts'
import { testAccessToken } from '../../test/tokenHelper.ts'
import { stubOpenIntake, stubQuotes } from '../../test/stubDownstreams.ts'
import { CoverageEventModel, CoverageModel } from './infrastructure/mongoModels.ts'
import { scheduleRenewalNotices } from './coverage.service.ts'

const testPrincipals: Record<string, Principal> = {
  'member@example.com': { subject: 'usr_member_test', roles: ['POLICYHOLDER'], displayName: 'Test Member' },
  'other@example.com': { subject: 'usr_other_test', roles: ['POLICYHOLDER'], displayName: 'Test Other' },
  'provider@example.com': { subject: 'usr_provider_test', roles: ['PROVIDER_STAFF'], displayName: 'Test Provider' },
}

async function login(email: string) {
  const principal = testPrincipals[email]
  if (!principal) throw new Error(`Unknown test user: ${email}`)
  return testAccessToken(principal)
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` }
}

let quoteCounter = 0

function registerQuote(id?: string) {
  quoteCounter += 1
  const quoteId = id ?? `quo_t${quoteCounter}`
  stubQuotes.set(quoteId, {
    id: quoteId,
    memberId: 'mbr_test_1',
    agentId: null,
    agentName: null,
    productId: 'prd_fam_10l',
    productName: null,
    planVersionId: 'plv_fam_v1',
    planVersion: 1,
    coverageType: 'FAMILY_FLOATER',
    members: [
      {
        memberRef: 'self',
        fullName: 'Test Member',
        relationship: 'SELF',
        dateOfBirth: '1990-05-15',
        age: 35,
        premiumPaise: 165000,
      },
    ],
    premium: {
      basePremiumPaise: 150000,
      ageLoadingPaise: 15000,
      dependentLoadingPaise: 0,
      subtotalPaise: 165000,
      floaterDiscountPaise: 0,
      taxablePaise: 165000,
      gstBps: 1800,
      gstPaise: 29700,
      totalPremiumPaise: 194700,
    },
    status: 'QUOTED',
    expiresAt: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString(),
    createdAt: '2026-01-01T00:00:00.000Z',
  })
  return quoteId
}

const validConsents = [
  { kind: 'TERMS_OF_SERVICE', version: '1.0', accepted: true },
  { kind: 'PRIVACY_NOTICE', version: '2.1', accepted: true },
]

let idemCounter = 0
function idemKey() {
  idemCounter += 1
  return `idem-key-${String(idemCounter).padStart(6, '0')}`
}

describe('coverage enrollments', () => {
  it('rejects unauthenticated enrollment', async () => {
    const response = await request(app)
      .post('/api/v1/coverage/enrollments')
      .set('Idempotency-Key', idemKey())
      .send({ quoteId: 'quo_x', consents: validConsents })

    expect(response.status).toBe(401)
  })

  it('requires an Idempotency-Key header', async () => {
    const token = await login('member@example.com')

    const response = await request(app)
      .post('/api/v1/coverage/enrollments')
      .set(auth(token))
      .send({ quoteId: 'quo_x', consents: validConsents })

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('activates coverage from a quote and records consents', async () => {
    const token = await login('member@example.com')
    const quoteId = registerQuote()

    const response = await request(app)
      .post('/api/v1/coverage/enrollments')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({ quoteId, consents: validConsents })

    expect(response.status).toBe(201)
    expect(response.body.id).toMatch(/^cov_/)
    expect(response.body.status).toBe('ACTIVE')
    expect(response.body.quoteId).toBe(quoteId)
    expect(response.body.memberId).toBe('mbr_test_1')
    expect(response.body.consents).toHaveLength(2)
    expect(response.body.consents[0].acceptedAt).toBeTruthy()
    expect(response.body.premium.totalPremiumPaise).toBe(194700)
    expect(response.body.activatedAt).toBeTruthy()

    expect(stubQuotes.get(quoteId)?.status).toBe('ACCEPTED')
  })

  it('blocks enrollment while underwriting is pending or declined', async () => {
    const token = await login('member@example.com')

    const pendingQuoteId = registerQuote()
    const pendingQuote = stubQuotes.get(pendingQuoteId)
    if (pendingQuote) pendingQuote.underwritingStatus = 'PENDING'

    const pending = await request(app)
      .post('/api/v1/coverage/enrollments')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({ quoteId: pendingQuoteId, consents: validConsents })
    expect(pending.status).toBe(409)
    expect(pending.body.error.code).toBe('UNDERWRITING_PENDING')
    expect(stubQuotes.get(pendingQuoteId)?.status).toBe('QUOTED')

    const declinedQuoteId = registerQuote()
    const declinedQuote = stubQuotes.get(declinedQuoteId)
    if (declinedQuote) declinedQuote.underwritingStatus = 'DECLINED'

    const declined = await request(app)
      .post('/api/v1/coverage/enrollments')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({ quoteId: declinedQuoteId, consents: validConsents })
    expect(declined.status).toBe(409)
    expect(declined.body.error.code).toBe('UNDERWRITING_DECLINED')
  })

  it('replays the same idempotency key without duplicating coverage', async () => {
    const token = await login('member@example.com')
    const quoteId = registerQuote()
    const key = idemKey()

    const first = await request(app)
      .post('/api/v1/coverage/enrollments')
      .set(auth(token))
      .set('Idempotency-Key', key)
      .send({ quoteId, consents: validConsents })
    expect(first.status).toBe(201)

    const replay = await request(app)
      .post('/api/v1/coverage/enrollments')
      .set(auth(token))
      .set('Idempotency-Key', key)
      .send({ quoteId, consents: validConsents })
    expect(replay.status).toBe(200)
    expect(replay.body.id).toBe(first.body.id)
  })

  it('rejects a second enrollment for the same quote with a different key', async () => {
    const token = await login('member@example.com')
    const quoteId = registerQuote()

    const first = await request(app)
      .post('/api/v1/coverage/enrollments')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({ quoteId, consents: validConsents })
    expect(first.status).toBe(201)

    const second = await request(app)
      .post('/api/v1/coverage/enrollments')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({ quoteId, consents: validConsents })
    expect(second.status).toBe(409)
    expect(second.body.error.code).toBe('COVERAGE_EXISTS')
  })

  it('recovers enrollment when the quote was already accepted', async () => {
    const token = await login('member@example.com')
    const quoteId = registerQuote('quo_accepted_retry')
    stubQuotes.get(quoteId)!.status = 'ACCEPTED'

    const response = await request(app)
      .post('/api/v1/coverage/enrollments')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({ quoteId, consents: validConsents })

    expect(response.status).toBe(201)
    expect(response.body.quoteId).toBe(quoteId)
  })

  it('rejects foreign, expired, and unknown quotes', async () => {
    const token = await login('member@example.com')

    const foreign = await request(app)
      .post('/api/v1/coverage/enrollments')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({ quoteId: 'quo_foreign', consents: validConsents })
    expect(foreign.status).toBe(404)

    const expired = registerQuote('quo_expired_t')
    stubQuotes.get(expired)!.expiresAt = new Date(Date.now() - 1000).toISOString()
    const expiredResponse = await request(app)
      .post('/api/v1/coverage/enrollments')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({ quoteId: expired, consents: validConsents })
    expect(expiredResponse.status).toBe(409)
    expect(expiredResponse.body.error.code).toBe('QUOTE_NOT_ACCEPTABLE')

    const missing = await request(app)
      .post('/api/v1/coverage/enrollments')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({ quoteId: 'quo_does_not_exist', consents: validConsents })
    expect(missing.status).toBe(404)
  })

  it('validates the consent payload', async () => {
    const token = await login('member@example.com')
    const quoteId = registerQuote()

    const response = await request(app)
      .post('/api/v1/coverage/enrollments')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({ quoteId, consents: [{ kind: 'TERMS_OF_SERVICE', version: '1.0', accepted: false }] })

    expect(response.status).toBe(400)
  })

  it('denies enrollment to provider staff', async () => {
    const token = await login('provider@example.com')
    const quoteId = registerQuote()

    const response = await request(app)
      .post('/api/v1/coverage/enrollments')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({ quoteId, consents: validConsents })

    expect(response.status).toBe(403)
  })
})

describe('coverage reads and eligibility', () => {
  it('lists my coverages and enforces ownership on get-by-id', async () => {
    const token = await login('member@example.com')
    const otherToken = await login('other@example.com')
    const quoteId = registerQuote()

    const created = await request(app)
      .post('/api/v1/coverage/enrollments')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({ quoteId, consents: validConsents })
    expect(created.status).toBe(201)

    const mine = await request(app).get('/api/v1/coverage/me').set(auth(token))
    expect(mine.status).toBe(200)
    expect(mine.body.coverages.some((c: { id: string }) => c.id === created.body.id)).toBe(true)

    const fetched = await request(app)
      .get(`/api/v1/coverage/${created.body.id}`)
      .set(auth(token))
    expect(fetched.status).toBe(200)

    const foreign = await request(app)
      .get(`/api/v1/coverage/${created.body.id}`)
      .set(auth(otherToken))
    expect(foreign.status).toBe(404)

    const staffToken = await login('provider@example.com')
    const staffView = await request(app)
      .get(`/api/v1/coverage/${created.body.id}`)
      .set(auth(staffToken))
    expect(staffView.status).toBe(200)
  })

  it('answers self eligibility queries for members', async () => {
    const token = await login('member@example.com')
    const quoteId = registerQuote()
    await request(app)
      .post('/api/v1/coverage/enrollments')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({ quoteId, consents: validConsents })

    const eligible = await request(app)
      .get('/api/v1/coverage/eligibility?productId=prd_fam_10l')
      .set(auth(token))
    expect(eligible.status).toBe(200)
    expect(eligible.body.eligible).toBe(true)
    expect(eligible.body.memberId).toBe('mbr_test_1')
    expect(eligible.body.coverages.length).toBeGreaterThan(0)

    const otherProduct = await request(app)
      .get('/api/v1/coverage/eligibility?productId=prd_unrelated')
      .set(auth(token))
    expect(otherProduct.status).toBe(200)
    expect(otherProduct.body.eligible).toBe(false)
  })

  it('lets provider staff query eligibility by memberId but blocks members', async () => {
    const memberToken = await login('member@example.com')
    const staffToken = await login('provider@example.com')

    const staff = await request(app)
      .get('/api/v1/coverage/eligibility?memberId=mbr_test_1&productId=prd_fam_10l')
      .set(auth(staffToken))
    expect(staff.status).toBe(200)
    expect(staff.body.memberId).toBe('mbr_test_1')

    const foreignMember = await request(app)
      .get('/api/v1/coverage/eligibility?memberId=mbr_other')
      .set(auth(memberToken))
    expect(foreignMember.status).toBe(403)

    const ownMember = await request(app)
      .get('/api/v1/coverage/eligibility?memberId=mbr_test_1')
      .set(auth(memberToken))
    expect(ownMember.status).toBe(200)

    const staffNoMember = await request(app)
      .get('/api/v1/coverage/eligibility')
      .set(auth(staffToken))
    expect(staffNoMember.status).toBe(400)
  })
})

let directCounter = 0

async function insertCoverage(overrides: {
  coverageEnd?: Date
  status?: string
  productId?: string
  userId?: string
  cancelledAt?: Date | null
  cancellationReason?: string | null
}) {
  directCounter += 1
  const now = new Date()
  const doc = {
    _id: `cov_direct_${directCounter}`,
    memberId: 'mbr_test_1',
    userId: overrides.userId ?? 'usr_member_test',
    quoteId: `direct_quote_${directCounter}`,
    productId: overrides.productId ?? 'prd_fam_10l',
    planVersionId: 'plv_fam_v1',
    planVersion: 1,
    coverageType: 'FAMILY_FLOATER',
    members: [
      {
        memberRef: 'self',
        fullName: 'Test Member',
        relationship: 'SELF',
        dateOfBirth: '1990-05-15',
        age: 35,
        premiumPaise: 165000,
      },
    ],
    premium: {
      basePremiumPaise: 150000,
      ageLoadingPaise: 15000,
      dependentLoadingPaise: 0,
      subtotalPaise: 165000,
      floaterDiscountPaise: 0,
      taxablePaise: 165000,
      gstBps: 1800,
      gstPaise: 29700,
      totalPremiumPaise: 194700,
    },
    status: overrides.status ?? 'ACTIVE',
    consents: [{ kind: 'TERMS_OF_SERVICE', version: '1.0', acceptedAt: now }],
    idempotencyKey: `direct-idem-${directCounter}`,
    coverageStart: new Date(now.getTime() - 300 * 24 * 60 * 60 * 1000),
    coverageEnd:
      overrides.coverageEnd ?? new Date(now.getTime() + 300 * 24 * 60 * 60 * 1000),
    previousCoverageId: null,
    activatedAt: now,
    cancelledAt: overrides.cancelledAt ?? null,
    cancellationReason: overrides.cancellationReason ?? null,
    createdAt: now,
  }
  await CoverageModel.create(doc)
  return doc._id
}

async function enrollFreshCoverage(token: string) {
  const quoteId = registerQuote()
  const response = await request(app)
    .post('/api/v1/coverage/enrollments')
    .set(auth(token))
    .set('Idempotency-Key', idemKey())
    .send({ quoteId, consents: validConsents })
  expect(response.status).toBe(201)
  return response.body.id as string
}

describe('coverage renewals', () => {
  it('requires explicit acceptance before renewing coverage', async () => {
    const token = await login('member@example.com')
    const coverageId = await enrollFreshCoverage(token)

    const response = await request(app)
      .post(`/api/v1/coverage/${coverageId}/renew`)
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({})

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('previews a renewal with re-rated premium and contiguous term', async () => {
    const token = await login('member@example.com')
    const coverageId = await enrollFreshCoverage(token)

    const preview = await request(app)
      .get(`/api/v1/coverage/${coverageId}/renewal-preview`)
      .set(auth(token))

    expect(preview.status).toBe(200)
    expect(preview.body.coverageId).toBe(coverageId)
    expect(preview.body.renewable).toBe(true)
    expect(preview.body.rating.eligible).toBe(true)
    expect(preview.body.rating.premium.totalPremiumPaise).toBe(194700)
    expect(preview.body.renewalCoverageStart).toBe(preview.body.currentCoverageEnd)
  })

  it('renews coverage, links the successor, and closes the old term', async () => {
    const token = await login('member@example.com')
    const coverageId = await enrollFreshCoverage(token)
    const before = await request(app).get(`/api/v1/coverage/${coverageId}`).set(auth(token))
    const renewKey = idemKey()

    const renewed = await request(app)
      .post(`/api/v1/coverage/${coverageId}/renew`)
      .set(auth(token))
      .set('Idempotency-Key', renewKey)
      .send({ accepted: true })

    expect(renewed.status).toBe(201)
    expect(renewed.body.id).not.toBe(coverageId)
    expect(renewed.body.status).toBe('ACTIVE')
    expect(renewed.body.previousCoverageId).toBe(coverageId)
    expect(renewed.body.coverageStart).toBe(before.body.coverageEnd)
    expect(renewed.body.renewalAcceptedAt).toBeTruthy()
    expect(renewed.body.planVersion).toBe(1)

    const old = await request(app).get(`/api/v1/coverage/${coverageId}`).set(auth(token))
    expect(old.body.status).toBe('RENEWED')

    const replay = await request(app)
      .post(`/api/v1/coverage/${coverageId}/renew`)
      .set(auth(token))
      .set('Idempotency-Key', renewKey)
      .send({ accepted: true })
    expect(replay.status).toBe(200)
    expect(replay.body.id).toBe(renewed.body.id)

    const again = await request(app)
      .post(`/api/v1/coverage/${coverageId}/renew`)
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({ accepted: true })
    expect(again.status).toBe(200)
    expect(again.body.id).toBe(renewed.body.id)
  })

  it('renews a lapsed coverage within the grace window', async () => {
    const token = await login('member@example.com')
    const lapsedId = await insertCoverage({
      coverageEnd: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
    })

    const preview = await request(app)
      .get(`/api/v1/coverage/${lapsedId}/renewal-preview`)
      .set(auth(token))
    expect(preview.status).toBe(200)
    expect(preview.body.renewable).toBe(true)

    const coverage = await request(app).get(`/api/v1/coverage/${lapsedId}`).set(auth(token))
    expect(coverage.body.status).toBe('LAPSED')

    const renewed = await request(app)
      .post(`/api/v1/coverage/${lapsedId}/renew`)
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({ accepted: true })
    expect(renewed.status).toBe(201)
    expect(renewed.body.previousCoverageId).toBe(lapsedId)
  })

  it('rejects renewal after the grace window closes', async () => {
    const token = await login('member@example.com')
    const expiredId = await insertCoverage({
      coverageEnd: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000),
    })

    const preview = await request(app)
      .get(`/api/v1/coverage/${expiredId}/renewal-preview`)
      .set(auth(token))
    expect(preview.status).toBe(200)
    expect(preview.body.renewable).toBe(false)
    expect(preview.body.reason).toContain('renewal window')

    const renewed = await request(app)
      .post(`/api/v1/coverage/${expiredId}/renew`)
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({ accepted: true })
    expect(renewed.status).toBe(409)
    expect(renewed.body.error.code).toBe('COVERAGE_NOT_RENEWABLE')
  })

  it('blocks renewal when re-rating finds ineligible members', async () => {
    const token = await login('member@example.com')
    const quoteId = registerQuote('quo_ineligible')
    stubQuotes.get(quoteId)!.productId = 'prd_ineligible'
    const enrolled = await request(app)
      .post('/api/v1/coverage/enrollments')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({ quoteId, consents: validConsents })
    expect(enrolled.status).toBe(201)

    const preview = await request(app)
      .get(`/api/v1/coverage/${enrolled.body.id}/renewal-preview`)
      .set(auth(token))
    expect(preview.status).toBe(200)
    expect(preview.body.renewable).toBe(false)
    expect(preview.body.rating.eligible).toBe(false)

    const renewed = await request(app)
      .post(`/api/v1/coverage/${enrolled.body.id}/renew`)
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({ accepted: true })
    expect(renewed.status).toBe(422)
    expect(renewed.body.error.code).toBe('RENEWAL_INELIGIBLE')
  })

  it('denies renewal to foreign members and provider staff', async () => {
    const memberToken = await login('member@example.com')
    const otherToken = await login('other@example.com')
    const staffToken = await login('provider@example.com')
    const coverageId = await enrollFreshCoverage(memberToken)

    const foreign = await request(app)
      .post(`/api/v1/coverage/${coverageId}/renew`)
      .set(auth(otherToken))
      .set('Idempotency-Key', idemKey())
      .send({ accepted: true })
    expect(foreign.status).toBe(404)

    const staff = await request(app)
      .post(`/api/v1/coverage/${coverageId}/renew`)
      .set(auth(staffToken))
      .set('Idempotency-Key', idemKey())
      .send({ accepted: true })
    expect(staff.status).toBe(403)
  })

  it('lists coverages due for renewal within the window for staff only', async () => {
    const memberToken = await login('member@example.com')
    const staffToken = await login('provider@example.com')
    const dueId = await insertCoverage({
      coverageEnd: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
    })
    const laterId = await insertCoverage({
      coverageEnd: new Date(Date.now() + 200 * 24 * 60 * 60 * 1000),
    })

    const memberView = await request(app)
      .get('/api/v1/coverage/renewals/due?withinDays=30')
      .set(auth(memberToken))
    expect(memberView.status).toBe(403)

    const due = await request(app)
      .get('/api/v1/coverage/renewals/due?withinDays=30')
      .set(auth(staffToken))
    expect(due.status).toBe(200)
    const ids = due.body.coverages.map((c: { id: string }) => c.id)
    expect(ids).toContain(dueId)
    expect(ids).not.toContain(laterId)
  })

  it('creates idempotent in-app renewal notices and allows only the member to read them', async () => {
    const memberToken = await login('member@example.com')
    const otherMemberToken = await login('other@example.com')
    const now = new Date(
      Date.UTC(new Date().getUTCFullYear() + 5, 0, 1),
    )
    const coverageIds = new Map<number, string>()
    for (const daysUntilRenewal of [30, 7, 1]) {
      const renewalDate = new Date(
        Date.UTC(
          now.getUTCFullYear(),
          now.getUTCMonth(),
          now.getUTCDate() + daysUntilRenewal,
        ),
      )
      coverageIds.set(daysUntilRenewal, await insertCoverage({ coverageEnd: renewalDate }))
    }

    expect(await scheduleRenewalNotices(now)).toBe(3)
    expect(await scheduleRenewalNotices(now)).toBe(0)

    const memberNotices = await request(app)
      .get('/api/v1/coverage/renewal-notices')
      .set(auth(memberToken))
    expect(memberNotices.status).toBe(200)
    expect(memberNotices.body.notices).toHaveLength(3)
    for (const [daysBeforeRenewal, coverageId] of coverageIds) {
      const notice = memberNotices.body.notices.find(
        (item: { coverageId: string }) => item.coverageId === coverageId,
      )
      expect(notice).toMatchObject({
        coverageId,
        daysBeforeRenewal,
        readAt: null,
      })
      expect(notice.message).toContain('Review your renewal options')
    }

    const otherMemberNotices = await request(app)
      .get('/api/v1/coverage/renewal-notices')
      .set(auth(otherMemberToken))
    expect(otherMemberNotices.status).toBe(200)
    expect(otherMemberNotices.body.notices).toHaveLength(0)

    const noticeId = memberNotices.body.notices[0].id as string
    const deniedRead = await request(app)
      .post(`/api/v1/coverage/renewal-notices/${noticeId}/read`)
      .set(auth(otherMemberToken))
    expect(deniedRead.status).toBe(404)

    const markedRead = await request(app)
      .post(`/api/v1/coverage/renewal-notices/${noticeId}/read`)
      .set(auth(memberToken))
    expect(markedRead.status).toBe(200)
    expect(markedRead.body.notice.readAt).toBeTruthy()

    const unread = await request(app)
      .get('/api/v1/coverage/renewal-notices?unreadOnly=true')
      .set(auth(memberToken))
    expect(unread.status).toBe(200)
    expect(unread.body.notices).toHaveLength(2)
    expect(unread.body.notices.map((notice: { id: string }) => notice.id)).not.toContain(noticeId)
  })

  it('excludes lapsed coverages from eligibility', async () => {
    const token = await login('member@example.com')
    await insertCoverage({
      coverageEnd: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
      productId: 'prd_lapsed_only',
    })

    const result = await request(app)
      .get('/api/v1/coverage/eligibility?productId=prd_lapsed_only')
      .set(auth(token))
    expect(result.status).toBe(200)
    expect(result.body.eligible).toBe(false)
  })
})

describe('coverage cancellation and reinstatement', () => {
  it('rejects unauthenticated cancellation', async () => {
    const response = await request(app)
      .post('/api/v1/coverage/cov_any/cancel')
      .send({})

    expect(response.status).toBe(401)
  })

  it('cancels an active coverage with reason and emits an event', async () => {
    const token = await login('member@example.com')
    const coverageId = await enrollFreshCoverage(token)

    const cancelled = await request(app)
      .post(`/api/v1/coverage/${coverageId}/cancel`)
      .set(auth(token))
      .send({ reason: 'Member requested cancellation' })

    expect(cancelled.status).toBe(200)
    expect(cancelled.body.status).toBe('CANCELLED')
    expect(cancelled.body.cancelledAt).toBeTruthy()
    expect(cancelled.body.cancellationReason).toBe('Member requested cancellation')

    const event = await CoverageEventModel.findOne({
      coverageId,
      type: 'coverage.policy.cancelled',
    }).lean()
    expect(event).toBeTruthy()

    const again = await request(app)
      .post(`/api/v1/coverage/${coverageId}/cancel`)
      .set(auth(token))
      .send({})
    expect(again.status).toBe(409)
    expect(again.body.error.code).toBe('COVERAGE_NOT_CANCELLABLE')
  })

  it('reinstates a cancelled coverage within the grace window', async () => {
    const token = await login('member@example.com')
    const coverageId = await insertCoverage({ status: 'CANCELLED' })
    await CoverageModel.updateOne(
      { _id: coverageId },
      { $set: { cancelledAt: new Date(), cancellationReason: 'premium dispute' } },
    )

    const reinstated = await request(app)
      .post(`/api/v1/coverage/${coverageId}/reinstate`)
      .set(auth(token))
      .send({})

    expect(reinstated.status).toBe(200)
    expect(reinstated.body.status).toBe('ACTIVE')
    expect(reinstated.body.cancelledAt).toBeNull()
    expect(reinstated.body.cancellationReason).toBeNull()

    const event = await CoverageEventModel.findOne({
      coverageId,
      type: 'coverage.policy.reinstated',
    }).lean()
    expect(event).toBeTruthy()
  })

  it('rejects reinstatement after the grace window closes', async () => {
    const token = await login('member@example.com')
    const coverageId = await insertCoverage({
      status: 'CANCELLED',
      cancelledAt: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000),
      cancellationReason: 'lapsed dispute',
    })

    const response = await request(app)
      .post(`/api/v1/coverage/${coverageId}/reinstate`)
      .set(auth(token))
      .send({})

    expect(response.status).toBe(409)
    expect(response.body.error.code).toBe('REINSTATEMENT_WINDOW_CLOSED')
  })

  it('blocks cancellation while claims or prior authorizations are open', async () => {
    const token = await login('member@example.com')
    const coverageId = await enrollFreshCoverage(token)
    stubOpenIntake.set(coverageId, { openClaims: 1, openPriorAuthorizations: 0 })

    try {
      const blocked = await request(app)
        .post(`/api/v1/coverage/${coverageId}/cancel`)
        .set(auth(token))
        .send({})

      expect(blocked.status).toBe(409)
      expect(blocked.body.error.code).toBe('OPEN_CLAIMS_PRESENT')

      const stillActive = await CoverageModel.findById(coverageId).lean()
      expect(stillActive?.status).toBe('ACTIVE')
    } finally {
      stubOpenIntake.delete(coverageId)
    }
  })

  it('rejects cancellation by a non-owner staff principal', async () => {
    const memberToken = await login('member@example.com')
    const providerToken = await login('provider@example.com')
    const coverageId = await enrollFreshCoverage(memberToken)

    const response = await request(app)
      .post(`/api/v1/coverage/${coverageId}/cancel`)
      .set(auth(providerToken))
      .send({})

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('FORBIDDEN')
  })

  it('rejects cancellation of an already-lapsed coverage', async () => {
    const token = await login('member@example.com')
    const coverageId = await insertCoverage({
      coverageEnd: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
    })

    const response = await request(app)
      .post(`/api/v1/coverage/${coverageId}/cancel`)
      .set(auth(token))
      .send({})

    expect(response.status).toBe(409)
    expect(response.body.error.code).toBe('COVERAGE_NOT_CANCELLABLE')
  })
})
