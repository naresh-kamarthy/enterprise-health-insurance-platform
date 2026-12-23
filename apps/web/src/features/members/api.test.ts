import { afterEach, describe, expect, it, vi } from 'vitest'
import { lastCall, stubJsonFetch } from '@/test/fetchStub'
import {
  addDependent,
  fetchDependents,
  fetchMemberDependentsById,
  fetchMemberDirectory,
  fetchMemberProfile,
  fetchMemberProfileById,
  removeDependent,
  searchMembers,
  updateMemberProfile,
  uploadIdentityDocument,
} from './api'

vi.mock('@ehim/contracts', () => import('@/test/contractsMock'))

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('members api', () => {
  it('fetchMemberProfile and fetchMemberProfileById hit member routes', async () => {
    stubJsonFetch({ id: 'mbr_1' })
    await fetchMemberProfile()
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/members/me')

    await fetchMemberProfileById('mbr/1')
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/members/mbr%2F1')
  })

  it('updateMemberProfile patches with the parsed body', async () => {
    const fetchMock = stubJsonFetch({ id: 'mbr_1' })
    await updateMemberProfile({ fullName: 'New Name' } as never)
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe('/api/v1/members/me')
    expect(init.method).toBe('PATCH')
    expect(JSON.parse(init.body as string)).toEqual({ fullName: 'New Name' })
  })

  it('fetchMemberDependentsById filters to ACTIVE dependents', async () => {
    stubJsonFetch({
      dependents: [
        { id: 'dep_1', status: 'ACTIVE' },
        { id: 'dep_2', status: 'REMOVED' },
      ],
    })
    const dependents = await fetchMemberDependentsById('mbr_1')
    expect(dependents).toEqual([{ id: 'dep_1', status: 'ACTIVE' }])
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/members/mbr_1/dependents')
  })

  it('fetchDependents returns all dependents unfiltered', async () => {
    stubJsonFetch({ dependents: [{ id: 'dep_1', status: 'REMOVED' }] })
    expect(await fetchDependents()).toEqual([{ id: 'dep_1', status: 'REMOVED' }])
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/members/me/dependents')
  })

  it('searchMembers and fetchMemberDirectory hit lookup endpoints', async () => {
    stubJsonFetch({ members: [{ id: 'mbr_1' }] })
    expect(await searchMembers('ra')).toEqual([{ id: 'mbr_1' }])
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/members/search?q=ra')

    expect(await fetchMemberDirectory([])).toEqual([])
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1)

    await fetchMemberDirectory(['mbr_1', 'mbr/2'])
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/members/lookup?ids=mbr_1%2Cmbr%2F2')
  })

  it('addDependent posts and removeDependent deletes', async () => {
    const fetchMock = stubJsonFetch({ id: 'dep_new' })
    await addDependent({ fullName: 'Kid' } as never)
    expect(lastCall(fetchMock).url).toBe('/api/v1/members/me/dependents')
    expect(lastCall(fetchMock).init.method).toBe('POST')

    await removeDependent('dep/1')
    expect(lastCall(fetchMock).url).toBe('/api/v1/members/me/dependents/dep%2F1')
    expect(lastCall(fetchMock).init.method).toBe('DELETE')
  })

  it('uploadIdentityDocument validates type and size before uploading', async () => {
    const fetchMock = stubJsonFetch({})
    const badType = new File(['x'], 'x.txt', { type: 'text/plain' })
    await expect(uploadIdentityDocument('mbr_1', badType)).rejects.toThrow(
      'Only PDF, JPEG, and PNG files can be uploaded',
    )

    const tooBig = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.pdf', {
      type: 'application/pdf',
    })
    await expect(uploadIdentityDocument('mbr_1', tooBig)).rejects.toThrow(
      'File exceeds the 5 MB upload limit',
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('uploadIdentityDocument rejects when the file cannot be read', async () => {
    class FailingFileReader {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      result: string | null = null
      readAsDataURL() {
        this.onerror?.()
      }
    }
    vi.stubGlobal('FileReader', FailingFileReader)
    const file = new File(['hello'], 'id.pdf', { type: 'application/pdf' })
    await expect(uploadIdentityDocument('mbr_1', file)).rejects.toThrow(
      'Could not read the selected file',
    )
  })

  it('uploadIdentityDocument posts base64 content for valid files', async () => {
    stubJsonFetch({ id: 'doc_1' })
    const file = new File(['hello'], 'id.pdf', { type: 'application/pdf' })
    const doc = await uploadIdentityDocument('mbr_1', file)
    expect(doc).toEqual({ id: 'doc_1' })
    const { url, init } = lastCall(vi.mocked(fetch))
    expect(url).toBe('/api/v1/documents')
    const body = JSON.parse(init.body as string) as Record<string, unknown>
    expect(body.subjectType).toBe('MEMBER_PROFILE')
    expect(body.subjectId).toBe('mbr_1')
    expect(body.fileName).toBe('id.pdf')
    expect(body.contentType).toBe('application/pdf')
    expect(typeof body.contentBase64).toBe('string')
    expect((init.headers as Record<string, string>)['Idempotency-Key']).toBeTruthy()
  })
})
