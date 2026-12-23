import { afterEach, describe, expect, it, vi } from 'vitest'
import { lastCall, stubJsonFetch } from '@/test/fetchStub'
import {
  createProviderOrganization,
  fetchMyProviderOrganization,
  fetchProviders,
  updateProviderOrganization,
} from './api'

vi.mock('@ehim/contracts', () => import('@/test/contractsMock'))

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('providers api', () => {
  it('fetchProviders builds status and query params', async () => {
    const fetchMock = stubJsonFetch({ providers: [{ id: 'prv_1' }] })
    await fetchProviders('ACTIVE', '  city hospital  ')
    expect(lastCall(fetchMock).url).toBe('/api/v1/providers?status=ACTIVE&q=city+hospital')

    await fetchProviders()
    expect(lastCall(fetchMock).url).toBe('/api/v1/providers?status=ACTIVE')

    await fetchProviders('ALL', '   ')
    expect(lastCall(fetchMock).url).toBe('/api/v1/providers?status=ALL')
  })

  it('fetchMyProviderOrganization returns null on not-found errors', async () => {
    stubJsonFetch({ error: { message: 'Provider not found' } }, { ok: false, status: 404 })
    expect(await fetchMyProviderOrganization()).toBeNull()

    stubJsonFetch({ id: 'prv_1' })
    expect(await fetchMyProviderOrganization()).toEqual({ id: 'prv_1' })
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/providers/me')

    stubJsonFetch({ error: { message: 'boom' } }, { ok: false, status: 500 })
    await expect(fetchMyProviderOrganization()).rejects.toThrow('boom')
  })

  it('createProviderOrganization posts the parsed request', async () => {
    const fetchMock = stubJsonFetch({ id: 'prv_new' })
    await createProviderOrganization({ name: 'Hospital' } as never)
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe('/api/v1/providers')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toEqual({ name: 'Hospital' })
  })

  it('updateProviderOrganization patches the provider', async () => {
    const fetchMock = stubJsonFetch({ id: 'prv_1' })
    await updateProviderOrganization('prv/1', { name: 'New' } as never)
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe('/api/v1/providers/prv%2F1')
    expect(init.method).toBe('PATCH')
    expect(JSON.parse(init.body as string)).toEqual({ name: 'New' })
  })
})
