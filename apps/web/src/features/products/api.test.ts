import { afterEach, describe, expect, it, vi } from 'vitest'
import { lastCall, stubJsonFetch } from '@/test/fetchStub'
import {
  createPlanVersion,
  createProduct,
  deletePlanVersion,
  fetchPlanVersions,
  fetchProducts,
  transitionPlanVersionStatus,
} from './api'

vi.mock('@ehim/contracts', () => import('@/test/contractsMock'))

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('products api', () => {
  it('fetchProducts and fetchPlanVersions hit catalog routes with status', async () => {
    const fetchMock = stubJsonFetch({ products: [{ id: 'prd_1' }] })
    await fetchProducts('ALL')
    expect(lastCall(fetchMock).url).toBe('/api/v1/products?status=ALL')

    await fetchProducts()
    expect(lastCall(fetchMock).url).toBe('/api/v1/products?status=ACTIVE')

    const fetchMock2 = stubJsonFetch({ versions: [{ id: 'plv_1' }] })
    await fetchPlanVersions('prd/1', 'RETIRED')
    expect(lastCall(fetchMock2).url).toBe(
      '/api/v1/products/prd%2F1/versions?status=RETIRED',
    )
  })

  it('createProduct posts the parsed request', async () => {
    const fetchMock = stubJsonFetch({ id: 'prd_new' })
    await createProduct({ name: 'Plan' } as never)
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe('/api/v1/products')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toEqual({ name: 'Plan' })
  })

  it('createPlanVersion posts under the product', async () => {
    const fetchMock = stubJsonFetch({ id: 'plv_new' })
    await createPlanVersion('prd_1', { basePremiumPaise: 100 } as never)
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe('/api/v1/products/prd_1/versions')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toEqual({ basePremiumPaise: 100 })
  })

  it('transitionPlanVersionStatus posts status and deletePlanVersion deletes', async () => {
    const fetchMock = stubJsonFetch({ id: 'plv_1' })
    await transitionPlanVersionStatus('prd_1', 'plv_1', 'ACTIVE')
    expect(lastCall(fetchMock).url).toBe(
      '/api/v1/products/prd_1/versions/plv_1/status',
    )
    expect(JSON.parse(lastCall(fetchMock).init.body as string)).toEqual({ status: 'ACTIVE' })

    await deletePlanVersion('prd_1', 'plv/1')
    expect(lastCall(fetchMock).url).toBe('/api/v1/products/prd_1/versions/plv%2F1')
    expect(lastCall(fetchMock).init.method).toBe('DELETE')
  })
})
