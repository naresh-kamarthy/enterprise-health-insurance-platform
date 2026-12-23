import { afterEach, describe, expect, it, vi } from 'vitest'
import { lastCall, stubJsonFetch } from '@/test/fetchStub'
import {
  adjudicateClaim,
  adjudicateReviewQueue,
  decideClaim,
  decidePriorAuthorization,
  fetchCoverageClaimSummary,
  fetchMyClaims,
  fetchMyPriorAuthorizations,
  fetchReviewQueue,
  registerClaim,
  startClaimReview,
  startPriorAuthorizationReview,
  submitPriorAuthorization,
} from './api'

vi.mock('@ehim/contracts', () => import('@/test/contractsMock'))

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('claims api', () => {
  it('fetchMyPriorAuthorizations and fetchMyClaims list resources', async () => {
    stubJsonFetch({ priorAuthorizations: [{ id: 'pa_1' }] })
    expect(await fetchMyPriorAuthorizations()).toEqual([{ id: 'pa_1' }])
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/prior-authorizations')

    stubJsonFetch({ claims: [{ id: 'clm_1' }] })
    expect(await fetchMyClaims()).toEqual([{ id: 'clm_1' }])
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/claims')
  })

  it('submitPriorAuthorization and registerClaim post with idempotency keys', async () => {
    const fetchMock = stubJsonFetch({ id: 'pa_1' })
    await submitPriorAuthorization({} as never)
    let { url, init } = lastCall(fetchMock)
    expect(url).toBe('/api/v1/prior-authorizations')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>)['Idempotency-Key']).toBeTruthy()

    const fetchMock2 = stubJsonFetch({ id: 'clm_1' })
    await registerClaim({} as never)
    ;({ url, init } = lastCall(fetchMock2))
    expect(url).toBe('/api/v1/claims')
    expect(init.method).toBe('POST')
  })

  it('fetchCoverageClaimSummary encodes the coverage id', async () => {
    stubJsonFetch({ id: 'sum_1' })
    await fetchCoverageClaimSummary('cov/1')
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/claims/coverages/cov%2F1/summary')
  })

  it('fetchReviewQueue returns the queue payload', async () => {
    stubJsonFetch({ queue: [] })
    expect(await fetchReviewQueue()).toEqual({ queue: [] })
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/review/queue')
  })

  it('review start endpoints post without bodies', async () => {
    const fetchMock = stubJsonFetch({ id: 'x' })
    await startPriorAuthorizationReview('pa/1')
    expect(lastCall(fetchMock).url).toBe('/api/v1/prior-authorizations/pa%2F1/review/start')
    await startClaimReview('clm_1')
    expect(lastCall(fetchMock).url).toBe('/api/v1/claims/clm_1/review/start')
  })

  it('decision endpoints post parsed bodies', async () => {
    const fetchMock = stubJsonFetch({ id: 'x' })
    await decidePriorAuthorization('pa_1', { decision: 'APPROVED' } as never)
    expect(lastCall(fetchMock).url).toBe('/api/v1/prior-authorizations/pa_1/decision')
    expect(JSON.parse(lastCall(fetchMock).init.body as string)).toEqual({ decision: 'APPROVED' })

    await decideClaim('clm_1', { decision: 'DENIED' } as never)
    expect(lastCall(fetchMock).url).toBe('/api/v1/claims/clm_1/decision')
  })

  it('adjudicateClaim posts an empty request and adjudicateReviewQueue sends limit', async () => {
    const fetchMock = stubJsonFetch({ id: 'adj_1' })
    await adjudicateClaim('clm_1')
    expect(lastCall(fetchMock).url).toBe('/api/v1/claims/clm_1/adjudicate')
    expect(JSON.parse(lastCall(fetchMock).init.body as string)).toEqual({})

    const fetchMock2 = stubJsonFetch({ claims: [] })
    await adjudicateReviewQueue(5)
    expect(lastCall(fetchMock2).url).toBe('/api/v1/review/adjudicate')
    expect(JSON.parse(lastCall(fetchMock2).init.body as string)).toEqual({ limit: 5 })

    await adjudicateReviewQueue()
    expect(JSON.parse(lastCall(fetchMock2).init.body as string)).toEqual({})
  })
})
