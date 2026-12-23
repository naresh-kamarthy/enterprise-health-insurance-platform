import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('agents container', () => {
  it('fails fast when the repository is not initialized', async () => {
    vi.resetModules()
    const { agentRepository } = await import('./agents.container.ts')

    const calls: Array<() => Promise<unknown>> = [
      () => agentRepository.createAgentWithOutbox({} as never, {} as never),
      () => agentRepository.findAgentById('x'),
      () => agentRepository.findAgentByIdempotencyKey('u', 'k'),
      () => agentRepository.findAgentByUserId('u'),
      () => agentRepository.findAgentByAssignedMemberId('m'),
      () => agentRepository.updateAgent('x', {}),
      () => agentRepository.transitionAgentStatus('x', [], 'ACTIVE' as never, {} as never, {} as never),
      () => agentRepository.addAssignedMember('x', 'm'),
      () => agentRepository.removeAssignedMember('x', 'm'),
      () => agentRepository.listAgents({ limit: 1 }),
    ]
    for (const call of calls) {
      expect(call).toThrow('Agents repository has not been initialized')
    }
  })

  it('initAgentRepository requires MONGODB_URI', async () => {
    const original = process.env.MONGODB_URI
    delete process.env.MONGODB_URI
    vi.resetModules()
    try {
      const { initAgentRepository } = await import('./agents.container.ts')
      await expect(initAgentRepository()).rejects.toThrow('MONGODB_URI is required')
    } finally {
      if (original !== undefined) process.env.MONGODB_URI = original
    }
  })
})
