import { afterEach, describe, expect, it, vi } from 'vitest'

const METHODS = [
  'createQuote',
  'createQuoteWithUnderwritingCase',
  'findQuoteById',
  'acceptQuote',
  'listQuotesForUser',
  'listQuotesForAgent',
  'listAllQuotes',
] as const

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('quotes container', () => {
  it('fails fast when the repository is not initialized', async () => {
    vi.resetModules()
    const { quotesRepository } = await import('./quotes.container.ts')
    const repo = quotesRepository as unknown as Record<string, () => unknown>
    for (const method of METHODS) {
      expect(() => repo[method]()).toThrow(/not been initialized/)
    }
  })

  it('initQuotesRepository requires MONGODB_URI', async () => {
    const original = process.env.MONGODB_URI
    delete process.env.MONGODB_URI
    vi.resetModules()
    try {
      const { initQuotesRepository } = await import('./quotes.container.ts')
      await expect(initQuotesRepository()).rejects.toThrow('MONGODB_URI is required')
    } finally {
      if (original !== undefined) process.env.MONGODB_URI = original
    }
  })
})
