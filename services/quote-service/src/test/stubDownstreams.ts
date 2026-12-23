import express from 'express'
import type { Server } from 'node:http'

const createdAt = '2026-01-01T00:00:00.000Z'
const updatedAt = '2026-01-01T00:00:00.000Z'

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
  updatedAt,
}

const stubDependents = [
  {
    id: 'dep_spouse',
    memberId: 'mbr_test_1',
    fullName: 'Test Spouse',
    relationship: 'SPOUSE',
    dateOfBirth: '1992-03-10',
    gender: 'FEMALE',
    phone: null,
    status: 'ACTIVE',
    createdAt,
    updatedAt,
  },
  {
    id: 'dep_child',
    memberId: 'mbr_test_1',
    fullName: 'Test Child',
    relationship: 'CHILD',
    dateOfBirth: '2018-06-01',
    gender: 'OTHER',
    phone: null,
    status: 'ACTIVE',
    createdAt,
    updatedAt,
  },
  {
    id: 'dep_old_child',
    memberId: 'mbr_test_1',
    fullName: 'Test Adult Child',
    relationship: 'CHILD',
    dateOfBirth: '1990-01-01',
    gender: 'OTHER',
    phone: null,
    status: 'ACTIVE',
    createdAt,
    updatedAt,
  },
]

const stubBenefitRules = {
  sumInsured: 1000000,
  roomRentCapPerDay: 5000,
  copayPercent: 10,
  exclusions: ['Cosmetic surgery'],
}

const stubEligibilityRules = {
  minEntryAge: 18,
  maxEntryAge: 65,
  maxChildAge: 25,
  allowedRelationships: ['SPOUSE', 'CHILD'],
  waitingPeriodDays: 30,
}

const stubPremiumRules = {
  basePremiumPaise: 150000,
  ageBandLoadings: [
    { minAge: 18, maxAge: 30, loadingBps: 0 },
    { minAge: 31, maxAge: 45, loadingBps: 2000 },
    { minAge: 46, maxAge: 65, loadingBps: 5000 },
  ],
  dependentLoadings: [
    { relationship: 'SPOUSE', loadingBps: 4000 },
    { relationship: 'CHILD', loadingBps: 3000 },
  ],
  familyFloaterDiscountBps: 1000,
  gstBps: 1800,
}

const stubProducts = [
  {
    id: 'prd_fam_10l',
    code: 'FAM_10L',
    name: 'Family Floater 10L',
    description: null,
    coverageType: 'FAMILY_FLOATER',
    sumInsured: 1000000,
    deductible: 0,
    status: 'ACTIVE',
    createdAt,
    updatedAt,
  },
  {
    id: 'prd_ind_5l',
    code: 'IND_5L',
    name: 'Individual 5L',
    description: null,
    coverageType: 'INDIVIDUAL',
    sumInsured: 500000,
    deductible: 0,
    status: 'ACTIVE',
    createdAt,
    updatedAt,
  },
  {
    id: 'prd_draft',
    code: 'DRAFT_5L',
    name: 'Draft Plan 5L',
    description: null,
    coverageType: 'INDIVIDUAL',
    sumInsured: 500000,
    deductible: 0,
    status: 'DRAFT',
    createdAt,
    updatedAt,
  },
  {
    id: 'prd_nover',
    code: 'NOVER_5L',
    name: 'No-Version Plan 5L',
    description: null,
    coverageType: 'INDIVIDUAL',
    sumInsured: 500000,
    deductible: 0,
    status: 'ACTIVE',
    createdAt,
    updatedAt,
  },
]

const stubVersions = [
  {
    id: 'plv_fam_v1',
    productId: 'prd_fam_10l',
    version: 1,
    status: 'ACTIVE',
    effectiveFrom: '2026-01-01',
    effectiveTo: null,
    benefitRules: stubBenefitRules,
    eligibilityRules: stubEligibilityRules,
    premiumRules: stubPremiumRules,
    createdAt,
    updatedAt,
  },
  {
    id: 'plv_ind_v1',
    productId: 'prd_ind_5l',
    version: 1,
    status: 'ACTIVE',
    effectiveFrom: '2026-01-01',
    effectiveTo: null,
    benefitRules: { ...stubBenefitRules, sumInsured: 500000 },
    eligibilityRules: stubEligibilityRules,
    premiumRules: stubPremiumRules,
    createdAt,
    updatedAt,
  },
  {
    id: 'plv_fam_draft',
    productId: 'prd_fam_10l',
    version: 2,
    status: 'DRAFT',
    effectiveFrom: '2027-01-01',
    effectiveTo: null,
    benefitRules: stubBenefitRules,
    eligibilityRules: stubEligibilityRules,
    premiumRules: stubPremiumRules,
    createdAt,
    updatedAt,
  },
]

const stubAgent = {
  id: 'agt_test_1',
  reference: 'AGT-2026-000001',
  userId: 'usr_agent_test',
  fullName: 'Test Agent',
  email: 'agent@example.com',
  phone: null,
  agencyId: null,
  parentAgentId: null,
  licenseNumber: 'IRDAI-AG-TEST',
  licenseExpiry: '2027-12-31',
  licenseExpired: false,
  status: 'ACTIVE',
  territory: null,
  productIds: [],
  assignedMemberIds: ['mbr_test_1'],
  statusHistory: [
    {
      status: 'PENDING',
      changedAt: createdAt,
      changedBy: 'usr_admin_test',
      note: 'Agent registered',
    },
  ],
  createdBy: 'usr_admin_test',
  createdAt,
  updatedAt,
}

const stubSuspendedAgent = {
  ...stubAgent,
  id: 'agt_test_suspended',
  reference: 'AGT-2026-000002',
  status: 'SUSPENDED',
}

const stubExpiredLicenseAgent = {
  ...stubAgent,
  id: 'agt_test_expired',
  reference: 'AGT-2026-000003',
  licenseExpired: true,
}

function listen(app: express.Express) {
  return new Promise<{ url: string; server: Server }>((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      resolve({ url: `http://127.0.0.1:${port}`, server })
    })
  })
}

export async function startStubDownstreams() {
  const memberApp = express()
  memberApp.get('/api/v1/members/me', (_req, res) => res.json(stubMemberProfile))
  memberApp.get('/api/v1/members/me/dependents', (_req, res) => res.json({ dependents: stubDependents }))
  memberApp.get('/api/v1/members/:memberId', (req, res) => {
    if (req.params.memberId !== stubMemberProfile.id) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'not found' } })
      return
    }
    res.json(stubMemberProfile)
  })
  memberApp.get('/api/v1/members/:memberId/dependents', (req, res) => {
    if (req.params.memberId !== stubMemberProfile.id) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'not found' } })
      return
    }
    res.json({ dependents: stubDependents })
  })

  const productApp = express()
  productApp.get('/api/v1/products/:productId', (req, res) => {
    if (req.params.productId === 'prd_broken') {
      res.status(500).json({ error: { code: 'STUB_FAILURE', message: 'stub failure' } })
      return
    }
    const product = stubProducts.find((entry) => entry.id === req.params.productId)
    if (!product) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'not found' } })
      return
    }
    res.json(product)
  })
  productApp.get('/api/v1/products/:productId/versions', (req, res) => {
    const status = req.query.status as string | undefined
    const versions = stubVersions.filter(
      (version) => version.productId === req.params.productId && (!status || version.status === status),
    )
    res.json({ versions })
  })
  productApp.get('/api/v1/products/:productId/versions/:versionId', (req, res) => {
    const version = stubVersions.find(
      (entry) => entry.id === req.params.versionId && entry.productId === req.params.productId,
    )
    if (!version) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'not found' } })
      return
    }
    res.json(version)
  })

  const agentApp = express()
  agentApp.get('/api/v1/agents/me', (_req, res) => res.json(stubAgent))
  agentApp.get('/api/v1/agents/assignments/me', (req, res) => {
    // Only the primary test member has an agent assignment; everyone else is
    // unassigned so AGENT_REQUIRED paths can be exercised.
    const token = req.headers.authorization?.replace(/^Bearer /, '') ?? ''
    const payload = token.split('.')[1]
    const sub = payload
      ? (JSON.parse(Buffer.from(payload, 'base64url').toString()) as { sub?: string }).sub
      : undefined
    res.json({
      memberId: 'mbr_test_1',
      agent: sub === 'usr_member_test' ? stubAgent : null,
    })
  })
  agentApp.get('/api/v1/agents/:agentId', (req, res) => {
    const agent = [stubAgent, stubSuspendedAgent, stubExpiredLicenseAgent].find(
      (entry) => entry.id === req.params.agentId,
    )
    if (!agent) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'not found' } })
      return
    }
    res.json(agent)
  })

  const member = await listen(memberApp)
  const product = await listen(productApp)
  const agent = await listen(agentApp)

  return {
    memberUrl: member.url,
    productUrl: product.url,
    agentUrl: agent.url,
    async close() {
      await Promise.all([
        new Promise<void>((resolve) => member.server.close(() => resolve())),
        new Promise<void>((resolve) => product.server.close(() => resolve())),
        new Promise<void>((resolve) => agent.server.close(() => resolve())),
      ])
    },
  }
}
