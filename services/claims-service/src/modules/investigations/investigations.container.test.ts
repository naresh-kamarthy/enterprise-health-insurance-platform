import { afterEach, describe, expect, it, vi } from 'vitest'

const METHODS = [
  'createInvestigationWithOutbox',
  'findInvestigationById',
  'findInvestigationByIdempotencyKey',
  'findOpenInvestigationForSubject',
  'applyInvestigationUpdate',
  'listInvestigations',
] as const

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('investigations container', () => {
  it('fails fast when the repository is not initialized', async () => {
    vi.resetModules()
    const { investigationRepository } = await import('./investigations.container.ts')
    const repo = investigationRepository as unknown as Record<string, () => unknown>
    for (const method of METHODS) {
      expect(() => repo[method]()).toThrow(/not been initialized/)
    }
  })

  it('initInvestigationRepository requires MONGODB_URI', async () => {
    const original = process.env.MONGODB_URI
    delete process.env.MONGODB_URI
    vi.resetModules()
    try {
      const { initInvestigationRepository } = await import('./investigations.container.ts')
      await expect(initInvestigationRepository()).rejects.toThrow('MONGODB_URI is required')
    } finally {
      if (original !== undefined) process.env.MONGODB_URI = original
    }
  })
})
