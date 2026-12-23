import { afterEach, describe, expect, it, vi } from 'vitest'
import { lastCall, stubJsonFetch } from '@/test/fetchStub'
import {
  addInvestigationFinding,
  closeInvestigation,
  createInvestigation,
  listInvestigations,
  setInvestigationRecommendation,
  startInvestigation,
} from './api'

vi.mock('@ehim/contracts', () => import('@/test/contractsMock'))

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('investigations api', () => {
  it('listInvestigations builds query params including assignedToMe', async () => {
    const fetchMock = stubJsonFetch({ investigations: [{ id: 'inv_1' }] })
    const investigations = await listInvestigations({
      subjectType: 'CLAIM',
      subjectId: 'clm_1',
      status: 'OPEN',
      assignedToMe: true,
      limit: 10,
    })
    expect(investigations).toEqual([{ id: 'inv_1' }])
    expect(lastCall(fetchMock).url).toBe(
      '/api/v1/investigations?subjectType=CLAIM&subjectId=clm_1&status=OPEN&assignedToMe=true&limit=10',
    )

    stubJsonFetch({ investigations: [] })
    await listInvestigations()
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/investigations')
  })

  it('createInvestigation posts with an idempotency key', async () => {
    const fetchMock = stubJsonFetch({ id: 'inv_new' })
    await createInvestigation({ subjectType: 'CLAIM', subjectId: 'clm_1' } as never)
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe('/api/v1/investigations')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>)['Idempotency-Key']).toBeTruthy()
  })

  it('lifecycle endpoints post to investigation subroutes', async () => {
    const fetchMock = stubJsonFetch({ id: 'inv_1' })

    await startInvestigation('inv/1')
    expect(lastCall(fetchMock).url).toBe('/api/v1/investigations/inv%2F1/start')

    await addInvestigationFinding('inv_1', { note: 'found' } as never)
    expect(lastCall(fetchMock).url).toBe('/api/v1/investigations/inv_1/findings')
    expect(JSON.parse(lastCall(fetchMock).init.body as string)).toEqual({ note: 'found' })

    await setInvestigationRecommendation('inv_1', { recommendation: 'APPROVE' } as never)
    expect(lastCall(fetchMock).url).toBe('/api/v1/investigations/inv_1/recommendation')

    await closeInvestigation('inv_1', { outcome: 'RESOLVED' } as never)
    expect(lastCall(fetchMock).url).toBe('/api/v1/investigations/inv_1/close')
  })
})
