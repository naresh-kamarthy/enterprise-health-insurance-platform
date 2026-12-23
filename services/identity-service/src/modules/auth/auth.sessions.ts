import { createHash, randomBytes } from 'node:crypto'
import type { AuthRepository } from './auth.repository.ts'
import type { AuthUser, RefreshSession } from './auth.types.ts'
import { env } from '../../config/env.ts'

export function hashRefreshToken(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

function createRefreshToken() {
  return randomBytes(48).toString('base64url')
}

export type SessionMeta = {
  userAgent?: string | null
  ipAddress?: string | null
}

export async function issueSession(repository: AuthRepository, user: AuthUser, meta: SessionMeta = {}) {
  const refreshToken = createRefreshToken()
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_SECONDS * 1000)
  const session = await repository.createSession({
    userId: user.id,
    tokenHash: hashRefreshToken(refreshToken),
    expiresAt,
    userAgent: meta.userAgent ?? null,
    ipAddress: meta.ipAddress ?? null,
  })

  return { refreshToken, session }
}

export async function rotateSession(
  repository: AuthRepository,
  refreshToken: string,
  meta: SessionMeta = {},
): Promise<{ session: RefreshSession; refreshToken: string; user: AuthUser } | null> {
  const tokenHash = hashRefreshToken(refreshToken)
  const existing = await repository.findSessionByTokenHash(tokenHash)

  if (!existing) return null

  if (existing.revokedAt) {
    await repository.revokeAllUserSessions(existing.userId)
    await repository.recordAuditEvent({
      type: 'REFRESH_REUSE_DETECTED',
      subject: existing.userId,
      metadata: { sessionId: existing.id },
    })
    return null
  }

  if (existing.expiresAt.getTime() <= Date.now()) {
    await repository.revokeSession(existing.id)
    return null
  }

  const user = await repository.findUserById(existing.userId)
  if (!user) {
    await repository.revokeSession(existing.id)
    return null
  }

  const nextRefreshToken = createRefreshToken()
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_SECONDS * 1000)
  const nextSession = await repository.createSession({
    userId: user.id,
    tokenHash: hashRefreshToken(nextRefreshToken),
    expiresAt,
    userAgent: meta.userAgent ?? existing.userAgent,
    ipAddress: meta.ipAddress ?? existing.ipAddress,
  })

  existing.revokedAt = new Date()
  existing.replacedBySessionId = nextSession.id
  await repository.revokeSession(existing.id)

  return { session: nextSession, refreshToken: nextRefreshToken, user }
}

export async function revokeSessionByRefreshToken(repository: AuthRepository, refreshToken: string) {
  const session = await repository.findSessionByTokenHash(hashRefreshToken(refreshToken))
  if (!session) return null

  await repository.revokeSession(session.id)
  return session
}

export function sessionCookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    secure: env.AUTH_COOKIE_SECURE,
    sameSite: 'strict' as const,
    path: '/api/v1/auth',
    maxAge: maxAgeSeconds * 1000,
  }
}
