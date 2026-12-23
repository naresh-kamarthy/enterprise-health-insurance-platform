import request from 'supertest'
import { describe, expect, it } from 'vitest'
import type { Principal } from '@ehim/contracts'
import { app } from '../../app.ts'
import { testAccessToken } from '../../test/tokenHelper.ts'

const testPrincipals: Record<string, Principal> = {
  'member@example.com': { subject: 'usr_member_test', roles: ['POLICYHOLDER'], displayName: 'Test Member' },
  'provider@example.com': { subject: 'usr_provider_test', roles: ['PROVIDER_STAFF'], displayName: 'Test Provider' },
  'underwriter@example.com': { subject: 'usr_underwriter_test', roles: ['UNDERWRITER'], displayName: 'Test Underwriter' },
}

async function login(email: string) {
  const principal = testPrincipals[email]
  if (!principal) throw new Error(`Unknown test user: ${email}`)
  return testAccessToken(principal)
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` }
}

const productPayload = {
  code: 'FAMILY_FLOATER_10L',
  name: 'Family Floater 10L',
  description: 'Family floater cover up to ₹10 lakh',
  coverageType: 'FAMILY_FLOATER',
  sumInsured: 1000000,
  deductible: 5000,
}

describe('product catalogue', () => {
  it('rejects unauthenticated access', async () => {
    const response = await request(app).get('/api/v1/products')

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('AUTHENTICATION_REQUIRED')
  })

  it('denies catalogue management to member and provider roles', async () => {
    const memberToken = await login('member@example.com')
    const providerToken = await login('provider@example.com')

    for (const token of [memberToken, providerToken]) {
      const response = await request(app)
        .post('/api/v1/products')
        .set(auth(token))
        .send(productPayload)

      expect(response.status).toBe(403)
      expect(response.body.error.code).toBe('FORBIDDEN')
    }
  })

  it('lets underwriters create products that stay DRAFT until activated', async () => {
    const underwriterToken = await login('underwriter@example.com')
    const memberToken = await login('member@example.com')

    const created = await request(app)
      .post('/api/v1/products')
      .set(auth(underwriterToken))
      .send(productPayload)

    expect(created.status).toBe(201)
    expect(created.body.id).toMatch(/^prd_/)
    expect(created.body.status).toBe('DRAFT')
    expect(created.body.deductible).toBe(5000)

    const duplicate = await request(app)
      .post('/api/v1/products')
      .set(auth(underwriterToken))
      .send(productPayload)

    expect(duplicate.status).toBe(409)
    expect(duplicate.body.error.code).toBe('PRODUCT_CODE_TAKEN')

    const memberList = await request(app).get('/api/v1/products').set(auth(memberToken))
    expect(memberList.body.products.some((p: { id: string }) => p.id === created.body.id)).toBe(false)

    const activate = await request(app)
      .patch(`/api/v1/products/${created.body.id}`)
      .set(auth(underwriterToken))
      .send({ status: 'ACTIVE' })

    expect(activate.status).toBe(200)
    expect(activate.body.status).toBe('ACTIVE')

    const memberDetail = await request(app)
      .get(`/api/v1/products/${created.body.id}`)
      .set(auth(memberToken))

    expect(memberDetail.status).toBe(200)
    expect(memberDetail.body.code).toBe('FAMILY_FLOATER_10L')
  })

  it('validates product payloads', async () => {
    const underwriterToken = await login('underwriter@example.com')

    const badCode = await request(app)
      .post('/api/v1/products')
      .set(auth(underwriterToken))
      .send({ ...productPayload, code: 'lower case!' })

    expect(badCode.status).toBe(400)

    const badSumInsured = await request(app)
      .post('/api/v1/products')
      .set(auth(underwriterToken))
      .send({ ...productPayload, code: 'VALID_CODE_1', sumInsured: -100 })

    expect(badSumInsured.status).toBe(400)
  })

  it('scopes catalogue visibility by role', async () => {
    const underwriterToken = await login('underwriter@example.com')
    const memberToken = await login('member@example.com')

    const draft = await request(app)
      .post('/api/v1/products')
      .set(auth(underwriterToken))
      .send({ ...productPayload, code: 'INDIVIDUAL_5L_DRAFT', coverageType: 'INDIVIDUAL', sumInsured: 500000 })

    expect(draft.status).toBe(201)

    const memberAll = await request(app)
      .get('/api/v1/products?status=ALL')
      .set(auth(memberToken))

    expect(memberAll.body.products.some((p: { id: string }) => p.id === draft.body.id)).toBe(false)

    const underwriterAll = await request(app)
      .get('/api/v1/products?status=ALL')
      .set(auth(underwriterToken))

    expect(underwriterAll.body.products.some((p: { id: string }) => p.id === draft.body.id)).toBe(true)
  })

  it('handles missing products, invalid updates, and code conflicts', async () => {
    const underwriterToken = await login('underwriter@example.com')
    const memberToken = await login('member@example.com')

    const missing = await request(app)
      .get('/api/v1/products/prd_missing')
      .set(auth(memberToken))
    expect(missing.status).toBe(404)

    const badQuery = await request(app)
      .get('/api/v1/products?status=BOGUS')
      .set(auth(memberToken))
    expect(badQuery.status).toBe(400)

    const first = await request(app)
      .post('/api/v1/products')
      .set(auth(underwriterToken))
      .send({ ...productPayload, code: 'PATCH_TEST_A' })
    expect(first.status).toBe(201)

    const second = await request(app)
      .post('/api/v1/products')
      .set(auth(underwriterToken))
      .send({ ...productPayload, code: 'PATCH_TEST_B' })
    expect(second.status).toBe(201)

    // Renaming onto an existing code conflicts; unknown ids 404.
    const codeTaken = await request(app)
      .patch(`/api/v1/products/${second.body.id}`)
      .set(auth(underwriterToken))
      .send({ code: 'PATCH_TEST_A' })
    expect(codeTaken.status).toBe(409)
    expect(codeTaken.body.error.code).toBe('PRODUCT_CODE_TAKEN')

    const missingPatch = await request(app)
      .patch('/api/v1/products/prd_missing')
      .set(auth(underwriterToken))
      .send({ name: 'Nope' })
    expect(missingPatch.status).toBe(404)

    const badPatch = await request(app)
      .patch(`/api/v1/products/${first.body.id}`)
      .set(auth(underwriterToken))
      .send({ sumInsured: -1 })
    expect(badPatch.status).toBe(400)
  })
})
