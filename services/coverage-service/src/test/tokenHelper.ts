import { SignJWT } from 'jose'
import type { Principal } from '@ehim/contracts'

const secret = new TextEncoder().encode(
  process.env.JWT_ACCESS_SECRET ?? 'test-secret-that-is-at-least-32-characters',
)

export async function testAccessToken(principal: Principal) {
  return new SignJWT({ roles: principal.roles, displayName: principal.displayName })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(principal.subject)
    .setIssuer('ehim-api')
    .setAudience('ehim-web')
    .setIssuedAt()
    .setExpirationTime('15m')
    .sign(secret)
}
