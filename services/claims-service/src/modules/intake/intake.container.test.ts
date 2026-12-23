import { afterEach, describe, expect, it, vi } from 'vitest'

const METHODS = [
  'createPriorAuthorizationWithOutbox',
  'createClaimWithOutbox',
  'findPriorAuthorizationById',
  'findClaimById',
  'findPriorAuthorizationByIdempotencyKey',
  'findClaimByIdempotencyKey',
  'findOpenPriorAuthorizationDuplicate',
  'findDuplicateClaim',
  'listPriorAuthorizations',
  'listClaims',
  'findOverlappingClaims',
  'sumCoveragePayout',
  'countOpenIntakeByCoverage',
  'transitionPriorAuthorization',
  'transitionClaim',
  'updateClaimSignalStatus',
] as const

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('intake container', () => {
  it('fails fast when the repository is not initialized', async () => {
    vi.resetModules()
    const { intakeRepository } = await import('./intake.container.ts')
    const repo = intakeRepository as unknown as Record<string, () => unknown>
    for (const method of METHODS) {
      expect(() => repo[method]()).toThrow(/not been initialized/)
    }
  })

  it('initIntakeRepository requires MONGODB_URI', async () => {
    const original = process.env.MONGODB_URI
    delete process.env.MONGODB_URI
    vi.resetModules()
    try {
      const { initIntakeRepository } = await import('./intake.container.ts')
      await expect(initIntakeRepository()).rejects.toThrow('MONGODB_URI is required')
    } finally {
      if (original !== undefined) process.env.MONGODB_URI = original
    }
  })
})
