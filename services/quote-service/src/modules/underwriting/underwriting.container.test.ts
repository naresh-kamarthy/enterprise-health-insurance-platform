import { describe, expect, it, vi } from 'vitest'

const METHODS = [
  'findCaseById',
  'listCases',
  'startReview',
  'decide',
] as const

describe('underwriting container', () => {
  it('fails fast when the repository is not initialized', async () => {
    vi.resetModules()
    const { underwritingRepository } = await import('./underwriting.container.ts')
    const repo = underwritingRepository as unknown as Record<string, () => unknown>
    for (const method of METHODS) {
      expect(() => repo[method]()).toThrow(/not been initialized/)
    }
  })

})
