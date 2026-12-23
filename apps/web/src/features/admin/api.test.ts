import { afterEach, describe, expect, it, vi } from 'vitest'
import { lastCall, stubJsonFetch } from '@/test/fetchStub'
import {
  approveAdminUser,
  fetchAdminPing,
  fetchAdminUsers,
  fetchAuditEvents,
  fetchDocumentContent,
  fetchUserKycDocuments,
  provisionAdminUser,
  rejectAdminUser,
} from './api'

vi.mock('@ehim/contracts', () => import('@/test/contractsMock'))

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('admin api', () => {
  it('fetchAuditEvents returns parsed events', async () => {
    stubJsonFetch({ events: [{ id: 'evt_1', type: 'x', subject: null, occurredAt: 't', metadata: {} }] })
    const events = await fetchAuditEvents()
    expect(events).toHaveLength(1)
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/admin/audit-events')
  })

  it('fetchAdminPing returns the ping payload', async () => {
    stubJsonFetch({ status: 'ok' })
    expect(await fetchAdminPing()).toEqual({ status: 'ok' })
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/admin/ping')
  })

  it('fetchAdminUsers returns the user list', async () => {
    stubJsonFetch({ users: [{ id: 'usr_1' }] })
    expect(await fetchAdminUsers()).toEqual([{ id: 'usr_1' }])
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/admin/users')
  })

  it('provisionAdminUser posts the parsed request and unwraps user', async () => {
    const fetchMock = stubJsonFetch({ user: { id: 'usr_new' } })
    const user = await provisionAdminUser({ email: 'a@b.co' } as never)
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe('/api/v1/admin/users')
    expect(init.method).toBe('POST')
    expect(user).toEqual({ id: 'usr_new' })
  })

  it('approveAdminUser posts to the approve route', async () => {
    const fetchMock = stubJsonFetch({})
    await approveAdminUser('usr/1')
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe('/api/v1/admin/users/usr%2F1/approve')
    expect(init.method).toBe('POST')
  })

  it('rejectAdminUser includes a reason only when provided', async () => {
    const fetchMock = stubJsonFetch({})
    await rejectAdminUser('usr_1', 'duplicate account')
    let { url, init } = lastCall(fetchMock)
    expect(url).toBe('/api/v1/admin/users/usr_1/reject')
    expect(JSON.parse(init.body as string)).toEqual({ reason: 'duplicate account' })

    await rejectAdminUser('usr_1')
    ;({ url, init } = lastCall(fetchMock))
    expect(JSON.parse(init.body as string)).toEqual({})
  })

  it('fetchUserKycDocuments and fetchDocumentContent hit document routes', async () => {
    stubJsonFetch({ documents: [{ id: 'doc_1' }] })
    expect(await fetchUserKycDocuments('usr_1')).toEqual([{ id: 'doc_1' }])
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/documents/uploaded-by/usr_1')

    const fetchMock = stubJsonFetch({})
    const blob = await fetchDocumentContent('doc/1')
    expect(blob).toBeInstanceOf(Blob)
    expect(lastCall(fetchMock).url).toBe('/api/v1/documents/doc%2F1/content')
  })
})
