import { SignJWT, jwtVerify } from 'jose'
import { principalProfileSchema, type Principal } from '@ehim/contracts'
import { env } from '../../config/env.ts'

const secret = new TextEncoder().encode(env.JWT_ACCESS_SECRET)
const mfaSecret = new TextEncoder().encode(`${env.JWT_ACCESS_SECRET}:mfa`)
const verifySecrets = [env.JWT_ACCESS_SECRET, env.JWT_PREVIOUS_ACCESS_SECRET]
  .filter((value): value is string => typeof value === 'string' && value.length > 0)
  .map((value) => new TextEncoder().encode(value))
const JWT_VERIFY_OPTIONS = { issuer: 'ehim-api', audience: 'ehim-web' } as const

export async function createAccessToken(principal: Principal) {
  return new SignJWT({
    roles: principal.roles,
    displayName: principal.displayName,
    ...(principal.email ? { email: principal.email } : {}),
    ...(principal.accountStatus ? { accountStatus: principal.accountStatus } : {}),
    ...(principal.profile ? { profile: principal.profile } : {}),
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(principal.subject)
    .setIssuer('ehim-api')
    .setAudience('ehim-web')
    .setIssuedAt()
    .setExpirationTime(`${env.ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(secret)
}

export async function verifyAccessToken(token: string): Promise<Principal | null> {
  try {
    let payload: Awaited<ReturnType<typeof jwtVerify>>['payload'] | null = null
    for (const key of verifySecrets) {
      try {
        ;({ payload } = await jwtVerify(token, key, JWT_VERIFY_OPTIONS))
        break
      } catch {
        // try the next configured secret
      }
    }
    if (!payload) return null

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
      ...(() => {
        const profile = principalProfileSchema.safeParse(payload.profile)
        return profile.success ? { profile: profile.data } : {}
      })(),
    }
  } catch {
    return null
  }
}

export async function createMfaChallengeToken(userId: string) {
  return new SignJWT({ purpose: 'mfa-login' })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(userId)
    .setIssuer('ehim-api')
    .setAudience('ehim-mfa')
    .setIssuedAt()
    .setExpirationTime(`${env.MFA_CHALLENGE_TTL_SECONDS}s`)
    .sign(mfaSecret)
}

export async function verifyMfaChallengeToken(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, mfaSecret, {
      issuer: 'ehim-api',
      audience: 'ehim-mfa',
    })

    if (payload.purpose !== 'mfa-login' || typeof payload.sub !== 'string') return null
    return payload.sub
  } catch {
    return null
  }
}
