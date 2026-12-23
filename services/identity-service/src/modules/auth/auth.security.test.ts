import { SignJWT } from 'jose'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { app } from '../../app.ts'

const secret = new TextEncoder().encode(process.env.JWT_ACCESS_SECRET as string)
const wrongSecret = new TextEncoder().encode('wrong-secret-that-is-at-least-32-chars!')

function signToken(options: {
  key?: Uint8Array
  issuer?: string
  audience?: string
  expiresAt?: number
}) {
  const builder = new SignJWT({ roles: ['POLICYHOLDER'], displayName: 'Test Member' })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject('usr_member_test')
    .setIssuer(options.issuer ?? 'ehim-api')
    .setAudience(options.audience ?? 'ehim-web')
    .setIssuedAt()

  if (options.expiresAt !== undefined) {
    builder.setExpirationTime(options.expiresAt)
  } else {
    builder.setExpirationTime('15m')
  }

  return builder.sign(options.key ?? secret)
}

async function getMe(token: string) {
  return request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`)
}

describe('access token negative cases', () => {
  it('rejects malformed bearer tokens', async () => {
    const response = await getMe('not-a-jwt')

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('INVALID_ACCESS_TOKEN')
  })

  it('rejects tokens signed with a different secret', async () => {
    const token = await signToken({ key: wrongSecret })
    const response = await getMe(token)

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('INVALID_ACCESS_TOKEN')
  })

  it('rejects expired tokens', async () => {
    const token = await signToken({ expiresAt: Math.floor(Date.now() / 1000) - 60 })
    const response = await getMe(token)

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('INVALID_ACCESS_TOKEN')
  })

  it('rejects tokens with the wrong audience', async () => {
    const token = await signToken({ audience: 'ehim-other' })
    const response = await getMe(token)

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('INVALID_ACCESS_TOKEN')
  })

  it('rejects tokens with the wrong issuer', async () => {
    const token = await signToken({ issuer: 'ehim-other' })
    const response = await getMe(token)

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('INVALID_ACCESS_TOKEN')
  })
})
