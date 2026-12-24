import type { NextFunction, Request, Response } from 'express'
import { jwtVerify } from 'jose'
import type { PlatformRole, Principal } from '@ehim/contracts'
import { env } from '../config/env.ts'

const jwtSecrets = [env.JWT_ACCESS_SECRET, env.JWT_PREVIOUS_ACCESS_SECRET]
  .filter((value): value is string => typeof value === 'string' && value.length > 0)
  .map((value) => new TextEncoder().encode(value))

const JWT_VERIFY_OPTIONS = { issuer: 'ehim-api', audience: 'ehim-web' } as const

async function verifyJwt(token: string) {
  let lastError: unknown = null
  for (const secret of jwtSecrets) {
    try {
      return await jwtVerify(token, secret, JWT_VERIFY_OPTIONS)
    } catch (error) {
      lastError = error
    }
  }
  throw lastError
}

export type AuthenticatedRequest = Request & { principal?: Principal }

/**
 * Verifies the provided access token and returns the associated principal if valid.
 * @param token - The access token to verify.
 * @returns A Promise that resolves to the principal if the token is valid, or null if invalid.
 */
export async function verifyAccessToken(token: string): Promise<Principal | null> {
  try {
    const { payload } = await verifyJwt(token)

    if (!payload.sub || typeof payload.sub !== 'string') return null
    if (!Array.isArray(payload.roles) || !payload.roles.every((role) => typeof role === 'string')) {
      return null
    }

    return {
      subject: payload.sub,
      roles: payload.roles as Principal['roles'],
      displayName: typeof payload.displayName === 'string' ? payload.displayName : payload.sub,
      ...(typeof payload.email === 'string' ? { email: payload.email } : {}),
      ...(payload.accountStatus === 'INVITED' ||
      payload.accountStatus === 'PENDING' ||
      payload.accountStatus === 'ACTIVE' ||
      payload.accountStatus === 'REJECTED'
        ? { accountStatus: payload.accountStatus }
        : {}),
    }
  } catch {
    return null
  }
}

// Self-registered policyholders stay restricted until admin approval.
const PENDING_ALLOWED: Array<{ method: string; path: RegExp }> = []

/**
 * Checks if the given principal is a pending policyholder.
 * @param principal - The principal to check.
 * @returns True if the principal is a pending policyholder, false otherwise.
 */
function isPendingPolicyholder(principal: Principal) {
  return (
    (principal.accountStatus === 'INVITED' ||
      principal.accountStatus === 'PENDING' ||
      principal.accountStatus === 'REJECTED') &&
    principal.roles.includes('POLICYHOLDER')
  )
}

/**
 * Determines if the request is allowed for pending policyholders based on the method and path.
 * @param request - The authenticated request to check.
 * @returns True if the request is allowed, false otherwise.
 */
function isAllowedWhilePending(request: AuthenticatedRequest) {
  const path = request.originalUrl.split('?')[0] ?? ''
  return PENDING_ALLOWED.some((rule) => rule.method === request.method && rule.path.test(path))
}

/**
 * Middleware to require authentication for a request.
 * Verifies the access token and checks if the principal is allowed to proceed.
 * @param request - The authenticated request.
 * @param response - The response object.
 * @param next - The next middleware function.
 */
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

  if (isPendingPolicyholder(principal) && !isAllowedWhilePending(request)) {
    response.status(403).json({
      error: {
        code: 'ACCOUNT_NOT_APPROVED',
        message: 'Your account is pending verification and approval. Some features are unavailable.',
      },
    })
    return
  }

  next()
}

/**
 * Middleware to require specific roles for a request.
 * Checks if the authenticated principal has at least one of the required roles.
 * @param roles - The roles required to access the route.
 * @returns A middleware function that checks for the required roles.
 */
export function requireRole(...roles: PlatformRole[]) {
  return (request: AuthenticatedRequest, response: Response, next: NextFunction) => {
    if (!request.principal) {
      response.status(401).json({ error: { code: 'AUTHENTICATION_REQUIRED', message: 'Authentication is required' } })
      return
    }

    const allowed = request.principal.roles.some((role) => roles.includes(role))
    if (!allowed) {
      response.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' } })
      return
    }

    next()
  }
}
