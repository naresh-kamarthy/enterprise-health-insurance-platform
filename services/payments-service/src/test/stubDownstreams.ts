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

function coverageFixture(overrides: Record<string, unknown>) {
  return {
    id: 'cov_active',
    memberId: 'mbr_test_1',
    userId: 'usr_member_test',
    agentId: null,
    quoteId: 'quo_active',
    productId: 'prd_fam_10l',
    productName: null,
    planVersionId: 'plv_fam_v1',
    planVersion: 1,
    coverageType: 'FAMILY_FLOATER',
    members: [
      {
        memberRef: 'self',
        fullName: 'Test Member',
        relationship: 'SELF',
        dateOfBirth: '1990-05-15',
        age: 35,
        premiumPaise: 165000,
      },
    ],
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
    'cov_cancelled',
    coverageFixture({ id: 'cov_cancelled', status: 'CANCELLED' }),
  )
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
  resetStubCoverages()

  const coverageApp = express()
  coverageApp.get('/api/v1/coverage/:coverageId', (req, res) => {
    const coverage = stubCoverages.get(req.params.coverageId)
    if (!coverage) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'not found' } })
      return
    }
    res.json(coverage)
  })

  const coverage = await listen(coverageApp)

  return {
    coverageUrl: coverage.url,
    async close() {
      await new Promise<void>((resolve) => coverage.server.close(() => resolve()))
    },
  }
}
