import { afterEach, describe, expect, it, vi } from 'vitest'
import { coverageGateway, DownstreamError } from './payments.downstream.ts'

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

describe('payments coverageGateway', () => {
  it('returns undefined on 404 and schema mismatch, throws otherwise', async () => {
    stubFetch(404)
    expect(await coverageGateway.getCoverage('t', 'cov_1')).toBeUndefined()
    stubFetch(200, { unexpected: true })
    expect(await coverageGateway.getCoverage('t', 'cov_1')).toBeUndefined()
    stubFetch(503)
    await expect(coverageGateway.getCoverage('t', 'cov_1')).rejects.toBeInstanceOf(
      DownstreamError,
    )
  })
})
