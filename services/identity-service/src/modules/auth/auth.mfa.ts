import { generateSecret, generateURI, verify } from 'otplib'
import { env } from '../../config/env.ts'

export function createMfaSecret() {
  return generateSecret()
}

export function createMfaUri(email: string, secret: string) {
  return generateURI({
    issuer: 'EHIM',
    label: email,
    secret,
  })
}

type MfaVerifyOutcome = { valid: boolean; delta: number | null }

export async function verifyMfaToken(secret: string, token: string): Promise<MfaVerifyOutcome> {
  try {
    // epochTolerance: 90 accepts codes up to ~3 steps (90s) away so typical
    // phone-clock drift and codes entered just after rollover still verify.
    const result = await verify({ secret, token, epochTolerance: 90 })
    if (result.valid) return { valid: true, delta: result.delta ?? 0 }

    // Diagnostic: re-check with a wide window to distinguish clock skew from
    // a wrong secret — delta is the offset in 30s steps when it matches.
    const wide = await verify({ secret, token, epochTolerance: 900 })
    if (wide.valid) return { valid: false, delta: wide.delta ?? null }
    return { valid: false, delta: null }
  } catch {
    return { valid: false, delta: null }
  }
}

export function mfaChallengeTtlSeconds() {
  return env.MFA_CHALLENGE_TTL_SECONDS
}
