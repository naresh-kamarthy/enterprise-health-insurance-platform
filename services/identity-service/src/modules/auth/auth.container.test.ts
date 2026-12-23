import { afterEach, describe, expect, it, vi } from 'vitest'

const METHODS = [
  'createUser',
  'reinstateRejectedUser',
  'listUsers',
  'findUserByEmail',
  'findUserById',
  'setMfaSecret',
  'enableMfa',
  'createSession',
  'findSessionByTokenHash',
  'revokeSession',
  'revokeSessionIfOwned',
  'listSessionsForUser',
  'revokeAllUserSessions',
  'createPasswordResetToken',
  'findActivePasswordResetToken',
  'consumePasswordResetToken',
  'updateUserPassword',
  'createEmailVerificationToken',
  'findActiveEmailVerificationToken',
  'consumeEmailVerificationToken',
  'incrementEmailVerificationAttempts',
  'markEmailVerified',
  'setUserStatus',
  'recordAuditEvent',
  'listAuditEvents',
] as const

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('auth container', () => {
  it('fails fast when the repository is not initialized', async () => {
    vi.resetModules()
    const { authRepository } = await import('./auth.container.ts')
    const repo = authRepository as unknown as Record<string, () => unknown>
    for (const method of METHODS) {
      expect(() => repo[method]()).toThrow(/not been initialized/)
    }
  })

  it('initAuthRepository requires MONGODB_URI', async () => {
    const original = process.env.MONGODB_URI
    delete process.env.MONGODB_URI
    vi.resetModules()
    try {
      const { initAuthRepository } = await import('./auth.container.ts')
      await expect(initAuthRepository()).rejects.toThrow('MONGODB_URI is required')
    } finally {
      if (original !== undefined) process.env.MONGODB_URI = original
    }
  })
})
