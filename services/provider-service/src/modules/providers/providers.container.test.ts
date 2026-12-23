import { afterEach, describe, expect, it, vi } from 'vitest'

const METHODS = [
  'findProviderById',
  'findProviderByOwnerUserId',
  'createProvider',
  'updateProvider',
  'listProviders',
] as const

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('providers container', () => {
  it('fails fast when the repository is not initialized', async () => {
    vi.resetModules()
    const { providersRepository } = await import('./providers.container.ts')
    const repo = providersRepository as unknown as Record<string, () => unknown>
    for (const method of METHODS) {
      expect(() => repo[method]()).toThrow(/not been initialized/)
    }
  })

  it('initProvidersRepository requires MONGODB_URI', async () => {
    const original = process.env.MONGODB_URI
    delete process.env.MONGODB_URI
    vi.resetModules()
    try {
      const { initProvidersRepository } = await import('./providers.container.ts')
      await expect(initProvidersRepository()).rejects.toThrow('MONGODB_URI is required')
    } finally {
      if (original !== undefined) process.env.MONGODB_URI = original
    }
  })
})
