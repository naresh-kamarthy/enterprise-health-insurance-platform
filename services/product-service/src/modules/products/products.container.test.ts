import { afterEach, describe, expect, it, vi } from 'vitest'

const METHODS = [
  'findProductById',
  'findProductByCode',
  'createProduct',
  'updateProduct',
  'listProducts',
] as const

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('products container', () => {
  it('fails fast when the repository is not initialized', async () => {
    vi.resetModules()
    const { productsRepository } = await import('./products.container.ts')
    const repo = productsRepository as unknown as Record<string, () => unknown>
    for (const method of METHODS) {
      expect(() => repo[method]()).toThrow(/not been initialized/)
    }
  })

  it('initProductsRepository requires MONGODB_URI', async () => {
    const original = process.env.MONGODB_URI
    delete process.env.MONGODB_URI
    vi.resetModules()
    try {
      const { initProductsRepository } = await import('./products.container.ts')
      await expect(initProductsRepository()).rejects.toThrow('MONGODB_URI is required')
    } finally {
      if (original !== undefined) process.env.MONGODB_URI = original
    }
  })
})
