import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DownstreamError,
  HttpCoverageGateway,
  HttpMemberDirectory,
  HttpProductCatalog,
  HttpProviderDirectory,
} from './intake.downstream.ts'

const coverage = new HttpCoverageGateway()
const providers = new HttpProviderDirectory()
const catalog = new HttpProductCatalog()
const members = new HttpMemberDirectory()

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

describe('intake downstream clients', () => {
  it('returns undefined on 404 and throws DownstreamError otherwise', async () => {
    stubFetch(404)
    expect(await coverage.getCoverage('t', 'cov_1')).toBeUndefined()
    stubFetch(500)
    await expect(coverage.getCoverage('t', 'cov_1')).rejects.toMatchObject({
      name: 'DownstreamError',
      service: 'coverage-service',
      status: 500,
    })
  })

  it('returns undefined for schema-mismatched payloads', async () => {
    stubFetch(200, { unexpected: true })
    expect(await coverage.getCoverage('t', 'cov_1')).toBeUndefined()
    expect(await providers.getMyProvider('t')).toBeUndefined()
    expect(await providers.getProvider('t', 'prv_1')).toBeUndefined()
    expect(await catalog.getPlanVersion('t', 'prd_1', 'plv_1')).toBeUndefined()
    expect(await catalog.getProduct('t', 'prd_1')).toBeUndefined()
    expect(await members.getMyMemberProfile('t')).toBeUndefined()
  })

  it('provider lookups return undefined on 404', async () => {
    stubFetch(404)
    expect(await providers.getMyProvider('t')).toBeUndefined()
    expect(await providers.getProvider('t', 'prv_1')).toBeUndefined()
    expect(await catalog.getPlanVersion('t', 'prd_1', 'plv_1')).toBeUndefined()
    expect(await catalog.getProduct('t', 'prd_1')).toBeUndefined()
  })

  it('member directory returns empty dependents on 403/404 and schema mismatch', async () => {
    stubFetch(403)
    expect(await members.getMyMemberProfile('t')).toBeUndefined()
    expect(await members.getMyDependents('t')).toEqual([])
    stubFetch(404)
    expect(await members.getMyMemberProfile('t')).toBeUndefined()
    expect(await members.getMyDependents('t')).toEqual([])
    stubFetch(200, { unexpected: true })
    expect(await members.getMyDependents('t')).toEqual([])
  })

  it('member directory throws DownstreamError on server errors', async () => {
    stubFetch(502)
    await expect(members.getMyMemberProfile('t')).rejects.toBeInstanceOf(DownstreamError)
    await expect(members.getMyDependents('t')).rejects.toBeInstanceOf(DownstreamError)
    stubFetch(500)
    await expect(catalog.getProduct('t', 'prd_1')).rejects.toBeInstanceOf(DownstreamError)
  })
})
