import { afterEach, describe, expect, it, vi } from 'vitest'
import { DownstreamError, HttpMemberDirectory } from './agents.downstream.ts'

const directory = new HttpMemberDirectory()

const memberProfile = {
  id: 'mbr_1',
  userId: 'usr_1',
  fullName: 'Member One',
  dateOfBirth: '1990-01-01',
  gender: 'MALE',
  phone: '+919876543210',
  email: 'member@example.com',
  address: null,
  status: 'ACTIVE',
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
}

function stubFetch(status: number, body: unknown) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  }))
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('HttpMemberDirectory', () => {
  it('returns undefined for 404 and 403 responses', async () => {
    stubFetch(404, {})
    expect(await directory.getMyProfile('token')).toBeUndefined()
    stubFetch(403, {})
    expect(await directory.getMyProfile('token')).toBeUndefined()
  })

  it('throws DownstreamError for other non-ok responses', async () => {
    stubFetch(500, {})
    await expect(directory.getMyProfile('token')).rejects.toMatchObject({
      name: 'DownstreamError',
      service: 'member-service',
      status: 500,
    })
    await expect(directory.getMyProfile('token')).rejects.toBeInstanceOf(DownstreamError)
  })

  it('returns undefined when the payload fails schema validation', async () => {
    stubFetch(200, { unexpected: true })
    expect(await directory.getMyProfile('token')).toBeUndefined()
  })

  it('returns the parsed profile on success', async () => {
    stubFetch(200, memberProfile)
    const profile = await directory.getMyProfile('token')
    expect(profile?.id).toBe('mbr_1')
  })
})
