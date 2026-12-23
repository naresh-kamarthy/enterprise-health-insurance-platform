import request from 'supertest'
import { describe, expect, it } from 'vitest'
import type { Principal } from '@ehim/contracts'
import { app } from '../../app.ts'
import { testAccessToken } from '../../test/tokenHelper.ts'

const testPrincipals: Record<string, Principal> = {
  'member@example.com': { subject: 'usr_member_test', roles: ['POLICYHOLDER'], displayName: 'Test Member' },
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

const versionPayload = {
  effectiveFrom: '2026-01-01',
  benefitRules: {
    sumInsured: 1000000,
    roomRentCapPerDay: 5000,
    copayPercent: 10,
    exclusions: ['Cosmetic surgery'],
  },
  eligibilityRules: {
    minEntryAge: 18,
    maxEntryAge: 65,
    maxChildAge: 25,
    allowedRelationships: ['SPOUSE', 'CHILD'],
    waitingPeriodDays: 30,
  },
  premiumRules: {
    basePremiumPaise: 150000,
    ageBandLoadings: [
      { minAge: 18, maxAge: 30, loadingBps: 0 },
      { minAge: 31, maxAge: 45, loadingBps: 2000 },
      { minAge: 46, maxAge: 65, loadingBps: 5000 },
    ],
    dependentLoadings: [{ relationship: 'CHILD', loadingBps: 3000 }],
    familyFloaterDiscountBps: 1000,
    gstBps: 1800,
  },
}

async function createProductAndActivate(token: string, code: string) {
  const created = await request(app)
    .post('/api/v1/products')
    .set(auth(token))
    .send({
      code,
      name: `Plan ${code}`,
      coverageType: 'FAMILY_FLOATER',
      sumInsured: 1000000,
    })
  expect(created.status).toBe(201)

  const activated = await request(app)
    .patch(`/api/v1/products/${created.body.id}`)
    .set(auth(token))
    .send({ status: 'ACTIVE' })
  expect(activated.status).toBe(200)

  return created.body.id as string
}

describe('plan versions', () => {
  it('creates DRAFT versions with auto-incremented numbers and manages lifecycle', async () => {
    const underwriterToken = await login('underwriter@example.com')
    const memberToken = await login('member@example.com')
    const productId = await createProductAndActivate(underwriterToken, 'PLV_TEST_1')

    const created = await request(app)
      .post(`/api/v1/products/${productId}/versions`)
      .set(auth(underwriterToken))
      .send(versionPayload)

    expect(created.status).toBe(201)
    expect(created.body.version).toBe(1)
    expect(created.body.status).toBe('DRAFT')
    expect(created.body.premiumRules.basePremiumPaise).toBe(150000)

    const second = await request(app)
      .post(`/api/v1/products/${productId}/versions`)
      .set(auth(underwriterToken))
      .send({ ...versionPayload, effectiveFrom: '2027-01-01' })

    expect(second.status).toBe(201)
    expect(second.body.version).toBe(2)

    const memberList = await request(app)
      .get(`/api/v1/products/${productId}/versions`)
      .set(auth(memberToken))
    expect(memberList.body.versions).toHaveLength(0)

    const activate = await request(app)
      .post(`/api/v1/products/${productId}/versions/${created.body.id}/status`)
      .set(auth(underwriterToken))
      .send({ status: 'ACTIVE' })

    expect(activate.status).toBe(200)
    expect(activate.body.status).toBe('ACTIVE')

    const memberListAfter = await request(app)
      .get(`/api/v1/products/${productId}/versions`)
      .set(auth(memberToken))
    expect(memberListAfter.body.versions).toHaveLength(1)
    expect(memberListAfter.body.versions[0].id).toBe(created.body.id)

    const retire = await request(app)
      .post(`/api/v1/products/${productId}/versions/${created.body.id}/status`)
      .set(auth(underwriterToken))
      .send({ status: 'RETIRED' })

    expect(retire.status).toBe(200)
    expect(retire.body.status).toBe('RETIRED')

    const reactivate = await request(app)
      .post(`/api/v1/products/${productId}/versions/${created.body.id}/status`)
      .set(auth(underwriterToken))
      .send({ status: 'ACTIVE' })

    expect(reactivate.status).toBe(409)
    expect(reactivate.body.error.code).toBe('INVALID_VERSION_TRANSITION')
  })

  it('retires the previous ACTIVE version when a new one activates', async () => {
    const underwriterToken = await login('underwriter@example.com')
    const productId = await createProductAndActivate(underwriterToken, 'PLV_TEST_2')

    const v1 = await request(app)
      .post(`/api/v1/products/${productId}/versions`)
      .set(auth(underwriterToken))
      .send(versionPayload)
    const v2 = await request(app)
      .post(`/api/v1/products/${productId}/versions`)
      .set(auth(underwriterToken))
      .send({ ...versionPayload, effectiveFrom: '2027-01-01' })

    await request(app)
      .post(`/api/v1/products/${productId}/versions/${v1.body.id}/status`)
      .set(auth(underwriterToken))
      .send({ status: 'ACTIVE' })

    await request(app)
      .post(`/api/v1/products/${productId}/versions/${v2.body.id}/status`)
      .set(auth(underwriterToken))
      .send({ status: 'ACTIVE' })

    const versions = await request(app)
      .get(`/api/v1/products/${productId}/versions?status=ALL`)
      .set(auth(underwriterToken))

    const byId = Object.fromEntries(
      versions.body.versions.map((v: { id: string; status: string }) => [v.id, v.status]),
    )
    expect(byId[v1.body.id]).toBe('RETIRED')
    expect(byId[v2.body.id]).toBe('ACTIVE')
  })

  it('enforces DRAFT-only edits and deletes', async () => {
    const underwriterToken = await login('underwriter@example.com')
    const productId = await createProductAndActivate(underwriterToken, 'PLV_TEST_3')

    const created = await request(app)
      .post(`/api/v1/products/${productId}/versions`)
      .set(auth(underwriterToken))
      .send(versionPayload)

    const patch = await request(app)
      .patch(`/api/v1/products/${productId}/versions/${created.body.id}`)
      .set(auth(underwriterToken))
      .send({ effectiveTo: '2026-12-31' })
    expect(patch.status).toBe(200)
    expect(patch.body.effectiveTo).toBe('2026-12-31')

    await request(app)
      .post(`/api/v1/products/${productId}/versions/${created.body.id}/status`)
      .set(auth(underwriterToken))
      .send({ status: 'ACTIVE' })

    const immutablePatch = await request(app)
      .patch(`/api/v1/products/${productId}/versions/${created.body.id}`)
      .set(auth(underwriterToken))
      .send({ effectiveFrom: '2027-01-01' })
    expect(immutablePatch.status).toBe(409)
    expect(immutablePatch.body.error.code).toBe('PLAN_VERSION_IMMUTABLE')

    const immutableDelete = await request(app)
      .delete(`/api/v1/products/${productId}/versions/${created.body.id}`)
      .set(auth(underwriterToken))
    expect(immutableDelete.status).toBe(409)

    const draft = await request(app)
      .post(`/api/v1/products/${productId}/versions`)
      .set(auth(underwriterToken))
      .send(versionPayload)

    const deleteDraft = await request(app)
      .delete(`/api/v1/products/${productId}/versions/${draft.body.id}`)
      .set(auth(underwriterToken))
    expect(deleteDraft.status).toBe(204)
  })

  it('denies version management to policyholder roles', async () => {
    const underwriterToken = await login('underwriter@example.com')
    const memberToken = await login('member@example.com')
    const productId = await createProductAndActivate(underwriterToken, 'PLV_TEST_4')

    const created = await request(app)
      .post(`/api/v1/products/${productId}/versions`)
      .set(auth(underwriterToken))
      .send(versionPayload)

    const memberCreate = await request(app)
      .post(`/api/v1/products/${productId}/versions`)
      .set(auth(memberToken))
      .send(versionPayload)
    expect(memberCreate.status).toBe(403)

    const memberPatch = await request(app)
      .patch(`/api/v1/products/${productId}/versions/${created.body.id}`)
      .set(auth(memberToken))
      .send({ effectiveFrom: '2027-01-01' })
    expect(memberPatch.status).toBe(403)

    const memberDelete = await request(app)
      .delete(`/api/v1/products/${productId}/versions/${created.body.id}`)
      .set(auth(memberToken))
    expect(memberDelete.status).toBe(403)
  })

  it('returns 404s and 400s for missing or invalid version operations', async () => {
    const underwriterToken = await login('underwriter@example.com')
    const memberToken = await login('member@example.com')
    const productId = await createProductAndActivate(underwriterToken, 'PLV_TEST_5')

    const created = await request(app)
      .post(`/api/v1/products/${productId}/versions`)
      .set(auth(underwriterToken))
      .send(versionPayload)
    expect(created.status).toBe(201)

    // Unknown product / version lookups.
    const missingProductList = await request(app)
      .get('/api/v1/products/prd_missing/versions')
      .set(auth(memberToken))
    expect(missingProductList.status).toBe(404)

    const missingVersion = await request(app)
      .get(`/api/v1/products/${productId}/versions/plv_missing`)
      .set(auth(memberToken))
    expect(missingVersion.status).toBe(404)

    const missingProductCreate = await request(app)
      .post('/api/v1/products/prd_missing/versions')
      .set(auth(underwriterToken))
      .send(versionPayload)
    expect(missingProductCreate.status).toBe(404)

    const missingPatch = await request(app)
      .patch(`/api/v1/products/${productId}/versions/plv_missing`)
      .set(auth(underwriterToken))
      .send({ effectiveFrom: '2027-01-01' })
    expect(missingPatch.status).toBe(404)

    const missingStatus = await request(app)
      .post(`/api/v1/products/${productId}/versions/plv_missing/status`)
      .set(auth(underwriterToken))
      .send({ status: 'ACTIVE' })
    expect(missingStatus.status).toBe(404)

    const missingDelete = await request(app)
      .delete(`/api/v1/products/${productId}/versions/plv_missing`)
      .set(auth(underwriterToken))
    expect(missingDelete.status).toBe(404)

    // Invalid payloads.
    const badQuery = await request(app)
      .get(`/api/v1/products/${productId}/versions?status=BOGUS`)
      .set(auth(memberToken))
    expect(badQuery.status).toBe(400)

    const badCreate = await request(app)
      .post(`/api/v1/products/${productId}/versions`)
      .set(auth(underwriterToken))
      .send({ effectiveFrom: 'not-a-date' })
    expect(badCreate.status).toBe(400)

    const badPatch = await request(app)
      .patch(`/api/v1/products/${productId}/versions/${created.body.id}`)
      .set(auth(underwriterToken))
      .send({ premiumRules: 'nope' })
    expect(badPatch.status).toBe(400)

    const badStatus = await request(app)
      .post(`/api/v1/products/${productId}/versions/${created.body.id}/status`)
      .set(auth(underwriterToken))
      .send({ status: 'PUBLISHED' })
    expect(badStatus.status).toBe(400)
  })
})
