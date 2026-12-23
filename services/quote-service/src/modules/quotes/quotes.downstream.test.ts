import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DownstreamError,
  HttpAgentDirectory,
  HttpMemberDirectory,
  HttpPlanCatalog,
} from './quotes.downstream.ts'

const members = new HttpMemberDirectory()
const agents = new HttpAgentDirectory()
const catalog = new HttpPlanCatalog()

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

describe('quotes downstream clients', () => {
  it('member directory handles 404/403 and schema mismatches', async () => {
    stubFetch(404)
    await expect(members.getMyProfile('t')).rejects.toBeInstanceOf(DownstreamError)
    expect(await members.getProfile('t', 'mbr_1')).toBeUndefined()
    expect(await members.listDependents('t', 'mbr_1')).toEqual([])

    stubFetch(403)
    expect(await members.getProfile('t', 'mbr_1')).toBeUndefined()

    stubFetch(200, { unexpected: true })
    expect(await members.getMyProfile('t')).toBeUndefined()
    expect(await members.listMyDependents('t')).toEqual([])
    expect(await members.getProfile('t', 'mbr_1')).toBeUndefined()
    expect(await members.listDependents('t', 'mbr_1')).toEqual([])
  })

  it('member directory throws DownstreamError on server failures', async () => {
    stubFetch(500)
    await expect(members.getMyProfile('t')).rejects.toBeInstanceOf(DownstreamError)
    await expect(members.listMyDependents('t')).rejects.toBeInstanceOf(DownstreamError)
  })

  it('agent directory handles 404/403 and schema mismatches', async () => {
    stubFetch(404)
    expect(await agents.getAgent('t', 'agt_1')).toBeUndefined()
    expect(await agents.getMyAgent('t')).toBeUndefined()
    expect(await agents.getMyAssignment('t')).toBeNull()

    stubFetch(403)
    expect(await agents.getAgent('t', 'agt_1')).toBeUndefined()
    expect(await agents.getMyAgent('t')).toBeUndefined()
    expect(await agents.getMyAssignment('t')).toBeNull()

    stubFetch(200, { unexpected: true })
    expect(await agents.getAgent('t', 'agt_1')).toBeUndefined()
    expect(await agents.getMyAgent('t')).toBeUndefined()
    expect(await agents.getMyAssignment('t')).toBeNull()
  })

  it('agent directory throws DownstreamError on server failures', async () => {
    stubFetch(500)
    await expect(agents.getAgent('t', 'agt_1')).rejects.toBeInstanceOf(DownstreamError)
    await expect(agents.getMyAssignment('t')).rejects.toBeInstanceOf(DownstreamError)
  })

  it('plan catalog handles 404, schema mismatches, and status query', async () => {
    stubFetch(404)
    expect(await catalog.getProduct('t', 'prd_1')).toBeUndefined()
    expect(await catalog.getPlanVersion('t', 'prd_1', 'plv_1')).toBeUndefined()

    stubFetch(200, { unexpected: true })
    expect(await catalog.getProduct('t', 'prd_1')).toBeUndefined()
    expect(await catalog.listPlanVersions('t', 'prd_1')).toEqual([])
    expect(await catalog.listPlanVersions('t', 'prd_1', 'ACTIVE')).toEqual([])
    expect(await catalog.getPlanVersion('t', 'prd_1', 'plv_1')).toBeUndefined()

    stubFetch(500)
    await expect(catalog.getProduct('t', 'prd_1')).rejects.toBeInstanceOf(DownstreamError)
    await expect(catalog.listPlanVersions('t', 'prd_1')).rejects.toBeInstanceOf(DownstreamError)
  })
})
