import express from 'express'
import type { Server } from 'node:http'

const createdAt = '2026-01-01T00:00:00.000Z'

const stubPremium = {
  basePremiumPaise: 150000,
  ageLoadingPaise: 15000,
  dependentLoadingPaise: 0,
  subtotalPaise: 165000,
  floaterDiscountPaise: 0,
  taxablePaise: 165000,
  gstBps: 1800,
  gstPaise: 29700,
  totalPremiumPaise: 194700,
}

const stubMembers = [
  {
    memberRef: 'self',
    fullName: 'Test Member',
    relationship: 'SELF',
    dateOfBirth: '1990-05-15',
    age: 35,
    premiumPaise: 165000,
  },
]

function coverageFixture(overrides: Record<string, unknown>) {
  return {
    id: 'cov_active',
    memberId: 'mbr_test_1',
    userId: 'usr_member_test',
    agentId: null,
    quoteId: 'quo_active',
    productId: 'prd_fam_10l',
    productName: 'Family 10L Plan',
    planVersionId: 'plv_fam_v1',
    planVersion: 1,
    coverageType: 'FAMILY_FLOATER',
    members: stubMembers,
    premium: stubPremium,
    status: 'ACTIVE',
    consents: [{ kind: 'TERMS_OF_SERVICE', version: '1.0', acceptedAt: createdAt }],
    coverageStart: '2026-01-01',
    coverageEnd: '2026-12-31',
    previousCoverageId: null,
    activatedAt: createdAt,
    renewalAcceptedAt: null,
    cancelledAt: null,
    cancellationReason: null,
    createdAt,
    ...overrides,
  }
}

export const stubCoverages = new Map<string, Record<string, unknown>>()

function resetStubCoverages() {
  stubCoverages.clear()
  stubCoverages.set('cov_active', coverageFixture({}))
  stubCoverages.set(
    'cov_other_user',
    coverageFixture({ id: 'cov_other_user', userId: 'usr_other_test', memberId: 'mbr_other' }),
  )
  stubCoverages.set(
    'cov_inactive',
    coverageFixture({ id: 'cov_inactive', status: 'CANCELLED' }),
  )
  stubCoverages.set(
    'cov_lapsed',
    coverageFixture({
      id: 'cov_lapsed',
      status: 'LAPSED',
      coverageStart: '2019-01-01',
      coverageEnd: '2020-01-01',
    }),
  )
  stubCoverages.set(
    'cov_agg',
    coverageFixture({ id: 'cov_agg', memberId: 'mbr_test_1' }),
  )
  // Renewal chain: cov_prev termed 2025, cov_renewed continues from its end.
  // The waiting-period anchor is cov_prev's start (2025-01-01), already served.
  stubCoverages.set(
    'cov_prev',
    coverageFixture({
      id: 'cov_prev',
      memberId: 'mbr_test_1',
      status: 'RENEWED',
      coverageStart: '2025-01-01',
      coverageEnd: '2025-12-31',
    }),
  )
  stubCoverages.set(
    'cov_renewed',
    coverageFixture({
      id: 'cov_renewed',
      memberId: 'mbr_test_1',
      coverageStart: '2025-12-31',
      coverageEnd: '2026-12-31',
      previousCoverageId: 'cov_prev',
    }),
  )
  stubCoverages.set(
    'cov_short_window',
    coverageFixture({
      id: 'cov_short_window',
      coverageStart: '2026-06-01',
      coverageEnd: '2026-06-30',
    }),
  )
}

export const stubPlanVersions = new Map<string, Record<string, unknown>>()

function resetStubPlanVersions() {
  stubPlanVersions.clear()
  stubPlanVersions.set(
    'prd_fam_10l:plv_fam_v1',
    {
      id: 'plv_fam_v1',
      productId: 'prd_fam_10l',
      version: 1,
      status: 'ACTIVE',
      effectiveFrom: '2026-01-01',
      effectiveTo: null,
      benefitRules: {
        sumInsured: 1000000,
        roomRentCapPerDay: null,
        copayPercent: 10,
        exclusions: [],
      },
      eligibilityRules: {
        minEntryAge: 18,
        maxEntryAge: 65,
        maxChildAge: 25,
        allowedRelationships: ['SPOUSE', 'CHILD', 'PARENT', 'OTHER'],
        waitingPeriodDays: 30,
      },
      premiumRules: {
        basePremiumPaise: 150000,
        ageBandLoadings: [],
        dependentLoadings: [],
        familyFloaterDiscountBps: 0,
        gstBps: 1800,
      },
      createdAt,
      updatedAt: createdAt,
    },
  )
}

const stubProducts = new Map<string, Record<string, unknown>>()

function resetStubProducts() {
  stubProducts.clear()
  stubProducts.set('prd_fam_10l', {
    id: 'prd_fam_10l',
    code: 'FAM_10L',
    name: 'Family 10L Plan',
    description: null,
    coverageType: 'FAMILY_FLOATER',
    sumInsured: 1000000,
    deductible: 500,
    status: 'ACTIVE',
    createdAt,
    updatedAt: createdAt,
  })
}

const stubProviderOrg = {
  id: 'prv_test_1',
  ownerUserId: 'usr_provider_test',
  name: 'Test Provider Org',
  type: 'HOSPITAL',
  status: 'ACTIVE',
  contactEmail: null,
  contactPhone: null,
  address: null,
  createdAt,
  updatedAt: createdAt,
}

const stubMemberProfile = {
  id: 'mbr_test_1',
  userId: 'usr_member_test',
  fullName: 'Test Member',
  dateOfBirth: '1990-05-15',
  gender: 'MALE',
  phone: null,
  email: 'member@example.com',
  address: null,
  status: 'ACTIVE',
  createdAt,
  updatedAt: createdAt,
}

const stubDependents = [
  {
    id: 'dep_test_1',
    memberId: 'mbr_test_1',
    fullName: 'Test Spouse',
    relationship: 'SPOUSE',
    dateOfBirth: '1992-03-10',
    gender: 'FEMALE',
    phone: null,
    status: 'ACTIVE',
    createdAt,
    updatedAt: createdAt,
  },
]

function listen(app: express.Express) {
  return new Promise<{ url: string; server: Server }>((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      resolve({ url: `http://127.0.0.1:${port}`, server })
    })
  })
}

/**
 * Starts stub downstream services for testing purposes.
 * This function sets up stub endpoints for coverage, provider, product, and member services.
 */
export async function startStubDownstreams() {
  resetStubCoverages()
  resetStubPlanVersions()
  resetStubProducts()

  const coverageApp = express()
  coverageApp.get('/api/v1/coverage/:coverageId', (req, res) => {
    const coverage = stubCoverages.get(req.params.coverageId)
    if (!coverage) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'not found' } })
      return
    }

    // Mirror coverage-service visibility: owner or staff roles only.
    const header = req.headers.authorization
    const token = header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : ''
    let subject = ''
    let roles: string[] = []
    try {
      const payload = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString())
      subject = typeof payload.sub === 'string' ? payload.sub : ''
      roles = Array.isArray(payload.roles) ? payload.roles : []
    } catch {
      subject = ''
    }
    const staffRoles = ['AGENT', 'UNDERWRITER', 'PROVIDER_STAFF', 'CLAIMS_ANALYST', 'PLATFORM_ADMIN']
    const canView =
      coverage.userId === subject || roles.some((role) => staffRoles.includes(role))
    if (!canView) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'not found' } })
      return
    }

    res.json(coverage)
  })

  const providerApp = express()
  providerApp.get('/api/v1/providers/me', (_req, res) => res.json(stubProviderOrg))

  const productApp = express()
  productApp.get('/api/v1/products/:productId', (req, res) => {
    const product = stubProducts.get(req.params.productId)
    if (!product) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'not found' } })
      return
    }
    res.json(product)
  })
  productApp.get('/api/v1/products/:productId/versions/:versionId', (req, res) => {
    const version = stubPlanVersions.get(`${req.params.productId}:${req.params.versionId}`)
    if (!version) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'not found' } })
      return
    }
    res.json(version)
  })

  const memberApp = express()
  // Mirror member-service: /me endpoints only resolve for the token's owner.
  memberApp.use('/api/v1/members', (req, res, next) => {
    const header = req.headers.authorization
    const token = header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : ''
    let subject = ''
    try {
      const payload = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString())
      subject = typeof payload.sub === 'string' ? payload.sub : ''
    } catch {
      subject = ''
    }
    if (subject !== 'usr_member_test') {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'not found' } })
      return
    }
    next()
  })
  memberApp.get('/api/v1/members/me', (_req, res) => res.json(stubMemberProfile))
  memberApp.get('/api/v1/members/me/dependents', (_req, res) =>
    res.json({ dependents: stubDependents }),
  )

  const coverage = await listen(coverageApp)
  const provider = await listen(providerApp)
  const product = await listen(productApp)
  const member = await listen(memberApp)

  return {
    coverageUrl: coverage.url,
    providerUrl: provider.url,
    productUrl: product.url,
    memberUrl: member.url,
    async close() {
      await Promise.all([
        new Promise<void>((resolve) => coverage.server.close(() => resolve())),
        new Promise<void>((resolve) => provider.server.close(() => resolve())),
        new Promise<void>((resolve) => product.server.close(() => resolve())),
        new Promise<void>((resolve) => member.server.close(() => resolve())),
      ])
    },
  }
}
