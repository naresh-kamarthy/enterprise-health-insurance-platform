import { afterEach, describe, expect, it, vi } from 'vitest'
import { lastCall, stubJsonFetch } from '@/test/fetchStub'
import { listWorkflowRuns, triggerWorkflowRun } from './api'

vi.mock('@ehim/contracts', () => import('@/test/contractsMock'))

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('workflows api', () => {
  it('listWorkflowRuns builds query params', async () => {
    const fetchMock = stubJsonFetch({ runs: [{ id: 'run_1' }] })
    const runs = await listWorkflowRuns({
      claimId: 'clm_1',
      subjectType: 'CLAIM',
      status: 'RUNNING',
      limit: 5,
    })
    expect(runs).toEqual([{ id: 'run_1' }])
    expect(lastCall(fetchMock).url).toBe(
      '/api/v1/workflows/runs?claimId=clm_1&subjectType=CLAIM&status=RUNNING&limit=5',
    )

    stubJsonFetch({ runs: [] })
    await listWorkflowRuns()
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/workflows/runs')
  })

  it('triggerWorkflowRun posts and unwraps the run envelope', async () => {
    const fetchMock = stubJsonFetch({ run: { id: 'run_new' } })
    const run = await triggerWorkflowRun({ subjectType: 'CLAIM', subjectId: 'clm_1' } as never)
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe('/api/v1/workflows/runs')
    expect(init.method).toBe('POST')
    expect(run).toEqual({ id: 'run_new' })
  })
})
