import { afterEach, describe, expect, it, vi } from 'vitest'

const METHODS = [
  'createCoverageWithOutbox',
  'renewCoverage',
  'transitionCoverageStatus',
  'findCoverageById',
  'findCoverageByIdempotencyKey',
  'findCoverageByQuoteId',
  'findCoverageByPreviousCoverageId',
  'listCoveragesForUser',
  'listCoveragesForMember',
  'listCoveragesEndingBetween',
  'createRenewalNoticeWithOutbox',
  'listRenewalNotices',
  'markRenewalNoticeRead',
] as const

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('coverage container', () => {
  it('fails fast when the repository is not initialized', async () => {
    vi.resetModules()
    const { coverageRepository } = await import('./coverage.container.ts')
    const repo = coverageRepository as unknown as Record<string, () => unknown>
    for (const method of METHODS) {
      expect(() => repo[method]()).toThrow(/not been initialized/)
    }
  })

  it('initCoverageRepository requires MONGODB_URI', async () => {
    const original = process.env.MONGODB_URI
    delete process.env.MONGODB_URI
    vi.resetModules()
    try {
      const { initCoverageRepository } = await import('./coverage.container.ts')
      await expect(initCoverageRepository()).rejects.toThrow('MONGODB_URI is required')
    } finally {
      if (original !== undefined) process.env.MONGODB_URI = original
    }
  })
})
