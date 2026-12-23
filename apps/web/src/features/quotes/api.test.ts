import { afterEach, describe, expect, it, vi } from 'vitest'
import { lastCall, stubJsonFetch } from '@/test/fetchStub'
import {
  createQuote,
  fetchActivePlanVersions,
  fetchActiveProducts,
  fetchMyDependents,
  fetchMyProfile,
  fetchQuote,
  fetchQuotes,
} from './api'

vi.mock('@ehim/contracts', () => import('@/test/contractsMock'))

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('quotes api', () => {
  it('fetchActiveProducts and fetchActivePlanVersions hit catalog routes', async () => {
    const fetchMock = stubJsonFetch({ products: [{ id: 'prd_1' }] })
    await fetchActiveProducts()
    expect(lastCall(fetchMock).url).toBe('/api/v1/products?status=ACTIVE')

    const fetchMock2 = stubJsonFetch({ versions: [{ id: 'plv_1' }] })
    await fetchActivePlanVersions('prd/1')
    expect(lastCall(fetchMock2).url).toBe(
      '/api/v1/products/prd%2F1/versions?status=ACTIVE',
    )
  })

  it('fetchMyProfile and fetchMyDependents read member routes', async () => {
    stubJsonFetch({ id: 'mbr_1' })
    await fetchMyProfile()
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/members/me')

    stubJsonFetch({ dependents: [{ id: 'd1', status: 'ACTIVE' }, { id: 'd2', status: 'REMOVED' }] })
    expect(await fetchMyDependents()).toEqual([{ id: 'd1', status: 'ACTIVE' }])
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/members/me/dependents')
  })

  it('createQuote posts the parsed request', async () => {
    const fetchMock = stubJsonFetch({ id: 'quo_new' })
    await createQuote({ productId: 'prd_1' } as never)
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe('/api/v1/quotes')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toEqual({ productId: 'prd_1' })
  })

  it('fetchQuotes and fetchQuote list and get quotes', async () => {
    stubJsonFetch({ quotes: [{ id: 'quo_1' }] })
    expect(await fetchQuotes()).toEqual([{ id: 'quo_1' }])
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/quotes')

    stubJsonFetch({ id: 'quo/1' })
    await fetchQuote('quo/1')
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/quotes/quo%2F1')
  })
})
