import { afterEach, describe, expect, it, vi } from 'vitest'
import { HttpAgentDirectory } from './finance.downstream.ts'

const directory = new HttpAgentDirectory()

const agent = {
  id: 'agt_1',
  reference: 'AGT-0001',
  userId: 'usr_1',
  fullName: 'Agent One',
  email: 'agent@example.com',
  phone: '+919876543210',
  agencyId: null,
  parentAgentId: null,
  licenseNumber: 'IRDAI-AG-12345',
  licenseExpiry: '2030-01-01',
  licenseExpired: false,
  status: 'ACTIVE',
  territory: null,
  productIds: [],
  assignedMemberIds: [],
  statusHistory: [
    {
      status: 'ACTIVE',
      changedAt: '2026-01-01T00:00:00.000Z',
      changedBy: 'usr_admin_test',
      note: null,
    },
  ],
  createdBy: 'usr_admin_test',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

function stubFetch(status: number, body: unknown = {}) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  }))
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('HttpAgentDirectory', () => {
  it('returns undefined for 404/403 and schema mismatches', async () => {
    stubFetch(404)
    expect(await directory.getMyAgent('t')).toBeUndefined()
    stubFetch(403)
    expect(await directory.getMyAgent('t')).toBeUndefined()
    stubFetch(200, { unexpected: true })
    expect(await directory.getMyAgent('t')).toBeUndefined()
  })

  it('throws DownstreamError for other failures and returns the agent on success', async () => {
    stubFetch(500)
    await expect(directory.getMyAgent('t')).rejects.toMatchObject({
      name: 'DownstreamError',
      service: 'agent-service',
      status: 500,
    })
    stubFetch(200, agent)
    expect((await directory.getMyAgent('t'))?.id).toBe('agt_1')
  })
})
