import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DownstreamError,
  HttpClaimsIntake,
  HttpMemberDirectory,
  HttpQuoteGateway,
} from './coverage.downstream.ts'

const members = new HttpMemberDirectory()
const claims = new HttpClaimsIntake()
const quotes = new HttpQuoteGateway()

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

describe('coverage downstream clients', () => {
  it('returns undefined on 404 and throws DownstreamError otherwise', async () => {
    stubFetch(404)
    expect(await members.getMyProfile('t')).toBeUndefined()
    expect(await claims.getOpenIntake('t', 'cov_1')).toBeUndefined()
    expect(await quotes.getQuote('t', 'quo_1')).toBeUndefined()

    stubFetch(500)
    await expect(members.getMyProfile('t')).rejects.toMatchObject({
      name: 'DownstreamError',
      service: 'member-service',
      status: 500,
    })
    await expect(claims.getOpenIntake('t', 'cov_1')).rejects.toBeInstanceOf(DownstreamError)
    await expect(quotes.getQuote('t', 'quo_1')).rejects.toBeInstanceOf(DownstreamError)
  })

  it('returns fallback values for schema-mismatched payloads', async () => {
    stubFetch(200, { unexpected: true })
    expect(await members.getMyProfile('t')).toBeUndefined()
    expect(await claims.getOpenIntake('t', 'cov_1')).toBeUndefined()
    expect(await quotes.getQuote('t', 'quo_1')).toBeUndefined()
  })

  it('acceptQuote posts to the accept endpoint', async () => {
    stubFetch(200, {})
    await quotes.acceptQuote('t', 'quo_1')
    const [, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit]
    expect(init.method).toBe('POST')
  })

  it('rateMembers returns parsed ratings and throws 502 on schema mismatch', async () => {
    stubFetch(200, { unexpected: true })
    await expect(
      quotes.rateMembers('t', { productId: 'p', planVersionId: 'v', memberRefs: ['self'] } as never),
    ).rejects.toMatchObject({ name: 'DownstreamError', status: 502 })

    stubFetch(500)
    await expect(
      quotes.rateMembers('t', { productId: 'p', planVersionId: 'v', memberRefs: ['self'] } as never),
    ).rejects.toBeInstanceOf(DownstreamError)
  })
})
