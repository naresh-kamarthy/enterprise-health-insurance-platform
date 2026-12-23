import { afterEach, describe, expect, it, vi } from 'vitest'
import { lastCall, stubJsonFetch } from '@/test/fetchStub'
import {
  decideUnderwritingCase,
  listUnderwritingCases,
  startUnderwritingReview,
} from './api'

vi.mock('@ehim/contracts', () => import('@/test/contractsMock'))

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('underwriting api', () => {
  it('listUnderwritingCases builds query params', async () => {
    const fetchMock = stubJsonFetch({ cases: [{ id: 'case_1' }] })
    const cases = await listUnderwritingCases({
      status: 'UNDER_REVIEW',
      assignedToMe: true,
      limit: 10,
    })
    expect(cases).toEqual([{ id: 'case_1' }])
    expect(lastCall(fetchMock).url).toBe(
      '/api/v1/underwriting/cases?status=UNDER_REVIEW&assignedToMe=true&limit=10',
    )

    stubJsonFetch({ cases: [] })
    await listUnderwritingCases()
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/underwriting/cases')
  })

  it('startUnderwritingReview posts to the start route', async () => {
    const fetchMock = stubJsonFetch({ id: 'case_1' })
    await startUnderwritingReview('case/1')
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe('/api/v1/underwriting/cases/case%2F1/start')
    expect(init.method).toBe('POST')
  })

  it('decideUnderwritingCase posts the decision body', async () => {
    const fetchMock = stubJsonFetch({ id: 'case_1' })
    await decideUnderwritingCase('case_1', { decision: 'APPROVED' } as never)
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe('/api/v1/underwriting/cases/case_1/decision')
    expect(JSON.parse(init.body as string)).toEqual({ decision: 'APPROVED' })
  })
})
