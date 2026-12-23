import type { NextFunction, Response } from 'express'
import type { PlatformRole } from '@ehim/contracts'
import { verifyAccessToken } from './auth.tokens.ts'
import { authRepository } from './auth.container.ts'
import { logger } from '../../platform/logger.ts'
import type { AuthenticatedRequest } from './auth.types.ts'

async function recordAccessDenied(subject: string | null, requiredRoles: PlatformRole[]) {
  await authRepository.recordAuditEvent({
    type: 'ACCESS_DENIED',
    subject,
    metadata: { requiredRoles: requiredRoles.join(',') },
  })
  logger.info({ auditEvent: { type: 'ACCESS_DENIED', subject, requiredRoles } }, 'auth audit event')
}

export async function requireAuth(request: AuthenticatedRequest, response: Response, next: NextFunction) {
  const header = request.headers.authorization
  const token = header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : null

  if (!token) {
    response.status(401).json({ error: { code: 'AUTHENTICATION_REQUIRED', message: 'Authentication is required' } })
    return
  }

  const principal = await verifyAccessToken(token)
  if (!principal) {
    response.status(401).json({ error: { code: 'INVALID_ACCESS_TOKEN', message: 'Access token is invalid or expired' } })
    return
  }

  request.principal = principal
  next()
}

export function requireRole(...roles: PlatformRole[]) {
  return async (request: AuthenticatedRequest, response: Response, next: NextFunction) => {
    if (!request.principal) {
      response.status(401).json({ error: { code: 'AUTHENTICATION_REQUIRED', message: 'Authentication is required' } })
      return
    }

    const allowed = request.principal.roles.some((role) => roles.includes(role))
    if (!allowed) {
      await recordAccessDenied(request.principal.subject, roles)
      response.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' } })
      return
    }

    next()
  }
}
