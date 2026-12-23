import { afterEach, describe, expect, it, vi } from 'vitest'
import { lastCall, stubJsonFetch } from '@/test/fetchStub'
import {
  assignAgentMember,
  createAgent,
  fetchMyAgentAssignment,
  getMyAgent,
  listAgents,
  unassignAgentMember,
  updateAgent,
  updateAgentStatus,
} from './api'

vi.mock('@ehim/contracts', () => import('@/test/contractsMock'))

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('agents api', () => {
  it('listAgents builds query params and skips empty values', async () => {
    const fetchMock = stubJsonFetch({ agents: [{ id: 'agt_1' }] })
    const agents = await listAgents({ status: 'ACTIVE', agencyId: 'agy_1', limit: 10 })
    expect(agents).toEqual([{ id: 'agt_1' }])
    expect(lastCall(fetchMock).url).toBe('/api/v1/agents?status=ACTIVE&agencyId=agy_1&limit=10')

    stubJsonFetch({ agents: [] })
    await listAgents()
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/agents')
  })

  it('getMyAgent and fetchMyAgentAssignment hit their endpoints', async () => {
    stubJsonFetch({ id: 'agt_1' })
    await getMyAgent()
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/agents/me')

    stubJsonFetch({ agent: null })
    await fetchMyAgentAssignment()
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/agents/assignments/me')
  })

  it('createAgent posts with an idempotency key', async () => {
    const fetchMock = stubJsonFetch({ id: 'agt_new' })
    const agent = await createAgent({ fullName: 'Agent' } as never)
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe('/api/v1/agents')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>)['Idempotency-Key']).toBeTruthy()
    expect(agent).toEqual({ id: 'agt_new' })
  })

  it('updateAgent and updateAgentStatus target the agent routes', async () => {
    const fetchMock = stubJsonFetch({ id: 'agt_1' })
    await updateAgent('agt/1', { fullName: 'New' } as never)
    expect(lastCall(fetchMock).url).toBe('/api/v1/agents/agt%2F1')
    expect(lastCall(fetchMock).init.method).toBe('PATCH')

    await updateAgentStatus('agt_1', { status: 'SUSPENDED' } as never)
    expect(lastCall(fetchMock).url).toBe('/api/v1/agents/agt_1/status')
    expect(lastCall(fetchMock).init.method).toBe('POST')
  })

  it('assignAgentMember posts and unassignAgentMember deletes', async () => {
    const fetchMock = stubJsonFetch({ id: 'agt_1' })
    await assignAgentMember('agt_1', { memberId: 'mbr_1' } as never)
    expect(lastCall(fetchMock).url).toBe('/api/v1/agents/agt_1/assignments')
    expect(lastCall(fetchMock).init.method).toBe('POST')

    await unassignAgentMember('agt_1', 'mbr/1')
    expect(lastCall(fetchMock).url).toBe('/api/v1/agents/agt_1/assignments/mbr%2F1')
    expect(lastCall(fetchMock).init.method).toBe('DELETE')
  })
})
