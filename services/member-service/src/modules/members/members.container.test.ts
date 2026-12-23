import { afterEach, describe, expect, it, vi } from 'vitest'

const METHODS = [
  'findMemberByUserId',
  'findMemberById',
  'findMembersByIds',
  'searchMembers',
  'createMember',
  'updateMember',
  'createDependent',
  'listActiveDependents',
  'findDependentById',
  'updateDependent',
  'removeDependent',
] as const

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('members container', () => {
  it('fails fast when the repository is not initialized', async () => {
    vi.resetModules()
    const { membersRepository } = await import('./members.container.ts')
    const repo = membersRepository as unknown as Record<string, () => unknown>
    for (const method of METHODS) {
      expect(() => repo[method]()).toThrow(/not been initialized/)
    }
  })

  it('initMembersRepository requires MONGODB_URI', async () => {
    const original = process.env.MONGODB_URI
    delete process.env.MONGODB_URI
    vi.resetModules()
    try {
      const { initMembersRepository } = await import('./members.container.ts')
      await expect(initMembersRepository()).rejects.toThrow('MONGODB_URI is required')
    } finally {
      if (original !== undefined) process.env.MONGODB_URI = original
    }
  })
})
