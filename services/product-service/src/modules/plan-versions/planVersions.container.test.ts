import { afterEach, describe, expect, it, vi } from 'vitest'

const METHODS = [
  'findVersionById',
  'listVersions',
  'nextVersionNumber',
  'createVersion',
  'updateVersion',
  'setVersionStatus',
  'retireActiveVersionsForProduct',
  'deleteVersion',
] as const

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('planVersions container', () => {
  it('fails fast when the repository is not initialized', async () => {
    vi.resetModules()
    const { planVersionsRepository } = await import('./planVersions.container.ts')
    const repo = planVersionsRepository as unknown as Record<string, () => unknown>
    for (const method of METHODS) {
      expect(() => repo[method]()).toThrow(/not been initialized/)
    }
  })

  it('initPlanVersionsRepository requires MONGODB_URI', async () => {
    const original = process.env.MONGODB_URI
    delete process.env.MONGODB_URI
    vi.resetModules()
    try {
      const { initPlanVersionsRepository } = await import('./planVersions.container.ts')
      await expect(initPlanVersionsRepository()).rejects.toThrow('MONGODB_URI is required')
    } finally {
      if (original !== undefined) process.env.MONGODB_URI = original
    }
  })
})
