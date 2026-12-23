import { SignJWT } from 'jose'
import type { NextFunction, Response } from 'express'
import { describe, expect, it, vi } from 'vitest'
import type { Principal } from '@ehim/contracts'
import { requireAuth, requireRole, verifyAccessToken } from './auth.ts'
import type { AuthenticatedRequest } from './auth.ts'
import { testAccessToken } from '../test/tokenHelper.ts'

const secret = new TextEncoder().encode(
  process.env.JWT_ACCESS_SECRET ?? 'test-secret-that-is-at-least-32-characters',
)

function mockResponse() {
  const response = {
    statusCode: 0,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code
      return this
    },
    json(payload: unknown) {
      this.body = payload
      return this
    },
  }
  return response as unknown as Response & { statusCode: number; body: unknown }
}

function mockRequest(overrides: Partial<AuthenticatedRequest> = {}) {
  return {
    headers: {},
    method: 'GET',
    originalUrl: '/api/v1/agents',
    ...overrides,
  } as AuthenticatedRequest
}

async function signRaw(payload: Record<string, unknown>, options: { sub?: string; issuer?: string; audience?: string } = {}) {
  const jwt = new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuedAt()
    .setExpirationTime('15m')
  if (options.sub) jwt.setSubject(options.sub)
  jwt.setIssuer(options.issuer ?? 'ehim-api')
  jwt.setAudience(options.audience ?? 'ehim-web')
  return jwt.sign(secret)
}

describe('verifyAccessToken', () => {
  it('returns the principal for a valid token', async () => {
    const token = await signRaw(
      { roles: ['POLICYHOLDER'], displayName: 'Member One', email: 'member@example.com', accountStatus: 'ACTIVE' },
      { sub: 'usr_1' },
    )
    const principal = await verifyAccessToken(token)
    expect(principal).toEqual({
      subject: 'usr_1',
      roles: ['POLICYHOLDER'],
      displayName: 'Member One',
      email: 'member@example.com',
      accountStatus: 'ACTIVE',
    })
  })

  it('rejects malformed and wrongly-signed tokens', async () => {
    expect(await verifyAccessToken('not-a-jwt')).toBeNull()
    const foreign = await new SignJWT({ roles: ['PLATFORM_ADMIN'] })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('usr_x')
      .setIssuer('ehim-api')
      .setAudience('ehim-web')
      .setExpirationTime('15m')
      .sign(new TextEncoder().encode('a-different-secret-that-is-long-enough!!'))
    expect(await verifyAccessToken(foreign)).toBeNull()
  })

  it('rejects wrong issuer/audience and malformed claims', async () => {
    const wrongIssuer = await signRaw({ roles: ['PLATFORM_ADMIN'] }, { sub: 'usr_1', issuer: 'other' })
    expect(await verifyAccessToken(wrongIssuer)).toBeNull()

    const wrongAudience = await signRaw({ roles: ['PLATFORM_ADMIN'] }, { sub: 'usr_1', audience: 'other' })
    expect(await verifyAccessToken(wrongAudience)).toBeNull()

    const noSubject = await signRaw({ roles: ['PLATFORM_ADMIN'] })
    expect(await verifyAccessToken(noSubject)).toBeNull()

    const rolesNotArray = await signRaw({ roles: 'PLATFORM_ADMIN' }, { sub: 'usr_1' })
    expect(await verifyAccessToken(rolesNotArray)).toBeNull()

    const rolesNonString = await signRaw({ roles: [1, 2] }, { sub: 'usr_1' })
    expect(await verifyAccessToken(rolesNonString)).toBeNull()
  })

  it('omits optional claims when absent or unknown', async () => {
    const token = await signRaw({ roles: ['AGENT'], displayName: 42, accountStatus: 'WEIRD' }, { sub: 'usr_2' })
    const principal = await verifyAccessToken(token)
    expect(principal).toEqual({
      subject: 'usr_2',
      roles: ['AGENT'],
      displayName: 'usr_2',
    })
  })
})

describe('requireAuth', () => {
  it('rejects missing and malformed authorization headers', async () => {
    const noHeader = mockResponse()
    const next = vi.fn() as NextFunction
    await requireAuth(mockRequest(), noHeader, next)
    expect(noHeader.statusCode).toBe(401)
    expect(next).not.toHaveBeenCalled()

    const badScheme = mockResponse()
    await requireAuth(
      mockRequest({ headers: { authorization: 'Basic abc' } }),
      badScheme,
      vi.fn() as NextFunction,
    )
    expect(badScheme.statusCode).toBe(401)

    const badToken = mockResponse()
    await requireAuth(
      mockRequest({ headers: { authorization: 'Bearer garbage' } }),
      badToken,
      vi.fn() as NextFunction,
    )
    expect(badToken.statusCode).toBe(401)
    expect((badToken.body as { error: { code: string } }).error.code).toBe('INVALID_ACCESS_TOKEN')
  })

  it('attaches the principal and calls next for valid tokens', async () => {
    const token = await testAccessToken({ subject: 'usr_3', roles: ['PLATFORM_ADMIN'], displayName: 'Admin' })
    const request = mockRequest({ headers: { authorization: `Bearer ${token}` } })
    const response = mockResponse()
    const next = vi.fn() as NextFunction
    await requireAuth(request, response, next)
    expect(request.principal?.subject).toBe('usr_3')
    expect(next).toHaveBeenCalledOnce()
  })

  it('blocks pending policyholders outside the allowlist', async () => {
    const token = await signRaw(
      { roles: ['POLICYHOLDER'], displayName: 'Pending', accountStatus: 'PENDING' },
      { sub: 'usr_pending' },
    )
    const request = mockRequest({ headers: { authorization: `Bearer ${token}` } })
    const response = mockResponse()
    const next = vi.fn() as NextFunction
    await requireAuth(request, response, next)
    expect(response.statusCode).toBe(403)
    expect((response.body as { error: { code: string } }).error.code).toBe('ACCOUNT_NOT_APPROVED')
    expect(next).not.toHaveBeenCalled()
  })
})

describe('requireRole', () => {
  it('rejects unauthenticated and under-privileged requests', () => {
    const unauthenticated = mockResponse()
    const next = vi.fn() as NextFunction
    requireRole('PLATFORM_ADMIN')(mockRequest(), unauthenticated, next)
    expect(unauthenticated.statusCode).toBe(401)

    const forbidden = mockResponse()
    const memberRequest = mockRequest({
      principal: { subject: 'usr_m', roles: ['POLICYHOLDER'], displayName: 'Member' } satisfies Principal,
    })
    requireRole('PLATFORM_ADMIN')(memberRequest, forbidden, next)
    expect(forbidden.statusCode).toBe(403)
    expect((forbidden.body as { error: { code: string } }).error.code).toBe('FORBIDDEN')
  })

  it('calls next when the principal holds a required role', () => {
    const request = mockRequest({
      principal: { subject: 'usr_a', roles: ['PLATFORM_ADMIN'], displayName: 'Admin' } satisfies Principal,
    })
    const response = mockResponse()
    const next = vi.fn() as NextFunction
    requireRole('PLATFORM_ADMIN', 'AGENT')(request, response, next)
    expect(next).toHaveBeenCalledOnce()
  })
})
