import { describe, expect, it, vi } from 'vitest'

const METHODS = [
  'insertEvent',
  'listEvents',
  'claimProcessedEvent',
  'releaseProcessedEvent',
] as const

describe('eventInbox container', () => {
  it('fails fast when the repository is not initialized', async () => {
    vi.resetModules()
    const { eventInboxRepository } = await import('./eventInbox.container.ts')
    const repo = eventInboxRepository as unknown as Record<string, () => unknown>
    for (const method of METHODS) {
      expect(() => repo[method]()).toThrow(/not been initialized/)
    }
  })

})
