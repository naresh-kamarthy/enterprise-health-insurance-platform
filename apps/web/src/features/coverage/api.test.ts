import { afterEach, describe, expect, it, vi } from 'vitest'
import { lastCall, stubJsonFetch } from '@/test/fetchStub'
import {
  cancelCoverage,
  enrollFromQuote,
  fetchDueRenewals,
  fetchMemberEligibility,
  fetchMyCoverages,
  fetchMyEligibility,
  fetchRenewalNotices,
  fetchRenewalPreview,
  markRenewalNoticeRead,
  reinstateCoverage,
  renewCoverage,
} from './api'

vi.mock('@ehim/contracts', () => import('@/test/contractsMock'))

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('coverage api', () => {
  it('fetchMyCoverages lists coverages', async () => {
    stubJsonFetch({ coverages: [{ id: 'cov_1' }] })
    expect(await fetchMyCoverages()).toEqual([{ id: 'cov_1' }])
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/coverage/me')
  })

  it('eligibility endpoints build their query strings', async () => {
    stubJsonFetch({ eligible: true })
    await fetchMyEligibility('prd_1')
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/coverage/eligibility?productId=prd_1')

    await fetchMyEligibility()
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/coverage/eligibility')

    await fetchMemberEligibility('mbr/1', 'prd 2')
    expect(lastCall(vi.mocked(fetch)).url).toBe(
      '/api/v1/coverage/eligibility?memberId=mbr%2F1&productId=prd+2',
    )

    await fetchMemberEligibility('mbr_1')
    expect(lastCall(vi.mocked(fetch)).url).toBe(
      '/api/v1/coverage/eligibility?memberId=mbr_1',
    )
  })

  it('fetchDueRenewals defaults withinDays to 60', async () => {
    stubJsonFetch({ coverages: [] })
    await fetchDueRenewals()
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/coverage/renewals/due?withinDays=60')
    await fetchDueRenewals(30)
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/coverage/renewals/due?withinDays=30')
  })

  it('enrollFromQuote posts quoteId with all consent documents', async () => {
    const fetchMock = stubJsonFetch({ id: 'cov_new' })
    await enrollFromQuote('quo_1')
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe('/api/v1/coverage/enrollments')
    expect(init.method).toBe('POST')
    const body = JSON.parse(init.body as string) as {
      quoteId: string
      consents: { kind: string; version: string; accepted: boolean }[]
    }
    expect(body.quoteId).toBe('quo_1')
    expect(body.consents.length).toBeGreaterThan(0)
    expect(body.consents.every((c) => c.accepted)).toBe(true)
  })

  it('renewal preview, renew, cancel and reinstate hit coverage subroutes', async () => {
    const fetchMock = stubJsonFetch({ id: 'cov_1' })

    await fetchRenewalPreview('cov/1')
    expect(lastCall(fetchMock).url).toBe('/api/v1/coverage/cov%2F1/renewal-preview')

    await renewCoverage('cov_1')
    expect(lastCall(fetchMock).url).toBe('/api/v1/coverage/cov_1/renew')
    expect(JSON.parse(lastCall(fetchMock).init.body as string)).toEqual({ accepted: true })

    await cancelCoverage('cov_1', '  no longer needed  ')
    expect(lastCall(fetchMock).url).toBe('/api/v1/coverage/cov_1/cancel')
    expect(JSON.parse(lastCall(fetchMock).init.body as string)).toEqual({
      reason: 'no longer needed',
    })

    await cancelCoverage('cov_1', '   ')
    expect(JSON.parse(lastCall(fetchMock).init.body as string)).toEqual({})

    await reinstateCoverage('cov_1')
    expect(lastCall(fetchMock).url).toBe('/api/v1/coverage/cov_1/reinstate')
    expect(JSON.parse(lastCall(fetchMock).init.body as string)).toEqual({})
  })

  it('renewal notices list and mark-read endpoints', async () => {
    const fetchMock = stubJsonFetch({ notices: [] })
    await fetchRenewalNotices(true)
    expect(lastCall(fetchMock).url).toBe('/api/v1/coverage/renewal-notices?unreadOnly=true')

    await fetchRenewalNotices()
    expect(lastCall(fetchMock).url).toBe('/api/v1/coverage/renewal-notices')

    const fetchMock2 = stubJsonFetch({ notice: { id: 'ntc_1' } })
    await markRenewalNoticeRead('ntc/1')
    expect(lastCall(fetchMock2).url).toBe('/api/v1/coverage/renewal-notices/ntc%2F1/read')
    expect(lastCall(fetchMock2).init.method).toBe('POST')
  })
})
