import express from 'express'
import type { Server } from 'node:http'

const createdAt = '2026-01-01T00:00:00.000Z'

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

const stubQuoteMembers = [
  {
    memberRef: 'self',
    fullName: 'Test Member',
    relationship: 'SELF',
    dateOfBirth: '1990-05-15',
    age: 35,
    premiumPaise: 165000,
  },
]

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

export const stubQuotes = new Map<string, Record<string, unknown>>()

export const stubOpenIntake = new Map<
  string,
  { openClaims: number; openPriorAuthorizations: number }
>()

function resetStubQuotes() {
  stubQuotes.clear()
  stubQuotes.set('quo_active', {
    id: 'quo_active',
    memberId: 'mbr_test_1',
    agentId: null,
    agentName: null,
    productId: 'prd_fam_10l',
    productName: null,
    planVersionId: 'plv_fam_v1',
    planVersion: 1,
    coverageType: 'FAMILY_FLOATER',
    members: stubQuoteMembers,
    premium: stubPremium,
    status: 'QUOTED',
    expiresAt: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString(),
    createdAt,
  })
  stubQuotes.set('quo_accepted', {
    id: 'quo_accepted',
    memberId: 'mbr_test_1',
    agentId: null,
    agentName: null,
    productId: 'prd_fam_10l',
    productName: null,
    planVersionId: 'plv_fam_v1',
    planVersion: 1,
    coverageType: 'FAMILY_FLOATER',
    members: stubQuoteMembers,
    premium: stubPremium,
    status: 'ACCEPTED',
    expiresAt: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString(),
    createdAt,
  })
  stubQuotes.set('quo_expired', {
    id: 'quo_expired',
    memberId: 'mbr_test_1',
    agentId: null,
    agentName: null,
    productId: 'prd_fam_10l',
    productName: null,
    planVersionId: 'plv_fam_v1',
    planVersion: 1,
    coverageType: 'FAMILY_FLOATER',
    members: stubQuoteMembers,
    premium: stubPremium,
    status: 'QUOTED',
    expiresAt: new Date(Date.now() - 1000).toISOString(),
    createdAt,
  })
  stubQuotes.set('quo_foreign', {
    id: 'quo_foreign',
    memberId: 'mbr_other',
    agentId: null,
    agentName: null,
    productId: 'prd_fam_10l',
    productName: null,
    planVersionId: 'plv_fam_v1',
    planVersion: 1,
    coverageType: 'FAMILY_FLOATER',
    members: stubQuoteMembers,
    premium: stubPremium,
    status: 'QUOTED',
    expiresAt: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString(),
    createdAt,
  })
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
  resetStubQuotes()

  const memberApp = express()
  memberApp.get('/api/v1/members/me', (_req, res) => res.json(stubMemberProfile))

  const quoteApp = express()
  quoteApp.use(express.json())
  quoteApp.post('/api/v1/quotes/rate', (req, res) => {
    const body = req.body as {
      productId?: string
      members?: { memberRef?: string; relationship: string; dateOfBirth: string }[]
    }
    if (body.productId === 'prd_ineligible') {
      res.json({
        eligible: false,
        issues: [
          {
            memberRef: 'self',
            code: 'AGE_OUT_OF_RANGE',
            message: 'Entry age must be between 18 and 65',
          },
        ],
        planVersionId: 'plv_fam_v1',
        planVersion: 1,
        members: [],
        premium: null,
      })
      return
    }
    const members = (body.members ?? []).map((member, index) => ({
      memberRef: member.memberRef ?? `m${index + 1}`,
      relationship: member.relationship,
      dateOfBirth: member.dateOfBirth,
      age: new Date().getFullYear() - new Date(`${member.dateOfBirth}T00:00:00Z`).getUTCFullYear(),
      premiumPaise: 165000,
    }))
    res.json({
      eligible: true,
      issues: [],
      planVersionId: 'plv_fam_v1',
      planVersion: 1,
      members,
      premium: stubPremium,
    })
  })
  quoteApp.get('/api/v1/quotes/:quoteId', (req, res) => {
    const quote = stubQuotes.get(req.params.quoteId)
    if (!quote) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'not found' } })
      return
    }
    res.json(quote)
  })
  quoteApp.post('/api/v1/quotes/:quoteId/accept', (req, res) => {
    const quote = stubQuotes.get(req.params.quoteId)
    if (!quote) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'not found' } })
      return
    }
    if (quote.status === 'ACCEPTED') {
      res.json(quote)
      return
    }
    if (quote.status !== 'QUOTED' || new Date(quote.expiresAt as string).getTime() <= Date.now()) {
      res.status(409).json({ error: { code: 'QUOTE_NOT_ACCEPTABLE', message: 'not acceptable' } })
      return
    }
    quote.status = 'ACCEPTED'
    res.json(quote)
  })

  const claimsApp = express()
  claimsApp.get('/api/v1/claims/coverages/:coverageId/open-intake', (req, res) => {
    const counts = stubOpenIntake.get(req.params.coverageId) ?? {
      openClaims: 0,
      openPriorAuthorizations: 0,
    }
    res.json({ coverageId: req.params.coverageId, ...counts })
  })

  const member = await listen(memberApp)
  const quotes = await listen(quoteApp)
  const claims = await listen(claimsApp)

  return {
    memberUrl: member.url,
    quoteUrl: quotes.url,
    claimsUrl: claims.url,
    async close() {
      await Promise.all([
        new Promise<void>((resolve) => member.server.close(() => resolve())),
        new Promise<void>((resolve) => quotes.server.close(() => resolve())),
        new Promise<void>((resolve) => claims.server.close(() => resolve())),
      ])
    },
  }
}
