import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useDashboardData } from '@/features/dashboard/dashboardData'
import { renderWithProviders, setRole } from './helpers'

const coverage = {
  id: 'cov_1', memberId: 'mem_1', productId: 'prod_1', planVersionId: 'pv_1',
  coverageType: 'INPATIENT', status: 'ACTIVE',
  coverageStart: '2025-01-01', coverageEnd: '2026-01-01', planVersion: 'v1',
  premium: { totalPremiumPaise: 500000, currency: 'INR' },
  productName: 'Gold Health', members: [],
  createdAt: '2025-01-01T00:00:00.000Z', updatedAt: '2025-01-01T00:00:00.000Z',
}
const claim = {
  id: 'clm_1', reference: 'CLM-1', memberId: 'mem_1', status: 'UNDER_REVIEW',
  signals: [{ id: 's1', type: 'HIGH_AMOUNT', status: 'OPEN', detail: 'x', createdAt: '2025-01-01T00:00:00.000Z' }],
}
const priorAuth = { id: 'pa_1', reference: 'PA-1', memberId: 'mem_1', status: 'SUBMITTED' }
const uwCase = { id: 'uw_1', memberId: 'mem_1', status: 'PENDING' }
const investigation = { id: 'inv_1', memberId: 'mem_2', status: 'OPEN' }
const agent = { id: 'ag_1', status: 'PENDING' }
const product = { id: 'prod_1', code: 'GLD', name: 'Gold Health', status: 'DRAFT' }
const provider = { id: 'prov_1', name: 'Clinic', status: 'PENDING' }
const quote = { id: 'quo_1', status: 'QUOTED' }
const dueRenewal = { ...coverage, id: 'cov_2', memberId: 'mem_3', status: 'EXPIRING', coverageEnd: '2026-02-01' }
const commission = { id: 'com_1', status: 'ACCRUED' }

vi.mock('@/features/coverage/api', async (i) => ({
  ...(await i<typeof import('@/features/coverage/api')>()),
  fetchMyCoverages: vi.fn(async () => [coverage]),
  fetchMyEligibility: vi.fn(async () => ({ eligible: true })),
  fetchRenewalNotices: vi.fn(async () => [{ id: 'n1' }]),
  fetchDueRenewals: vi.fn(async () => [dueRenewal]),
}))
vi.mock('@/features/claims/api', async (i) => ({
  ...(await i<typeof import('@/features/claims/api')>()),
  fetchMyClaims: vi.fn(async () => [claim]),
  fetchMyPriorAuthorizations: vi.fn(async () => [priorAuth]),
}))
vi.mock('@/features/underwriting/api', async (i) => ({
  ...(await i<typeof import('@/features/underwriting/api')>()),
  listUnderwritingCases: vi.fn(async () => [uwCase]),
}))
vi.mock('@/features/investigations/api', async (i) => ({
  ...(await i<typeof import('@/features/investigations/api')>()),
  listInvestigations: vi.fn(async () => [investigation]),
}))
vi.mock('@/features/finance/api', async (i) => ({
  ...(await i<typeof import('@/features/finance/api')>()),
  listCommissions: vi.fn(async () => ({ entries: [commission], summary: {} })),
}))
vi.mock('@/features/payments/api', async (i) => ({
  ...(await i<typeof import('@/features/payments/api')>()),
  listPayments: vi.fn(async () => [{ id: 'pay_1', status: 'PENDING' }]),
}))
vi.mock('@/features/quotes/api', async (i) => ({
  ...(await i<typeof import('@/features/quotes/api')>()),
  fetchQuotes: vi.fn(async () => [quote, { id: 'quo_2', status: 'EXPIRED' }]),
  fetchMyProfile: vi.fn(async () => ({ id: 'mem_1', fullName: 'Test Member' })),
}))
vi.mock('@/features/agents/api', async (i) => ({
  ...(await i<typeof import('@/features/agents/api')>()),
  listAgents: vi.fn(async () => [agent, { id: 'ag_2', status: 'ACTIVE' }]),
}))
vi.mock('@/features/products/api', async (i) => ({
  ...(await i<typeof import('@/features/products/api')>()),
  fetchProducts: vi.fn(async () => [product, { id: 'prod_2', code: 'SLV', name: 'Silver', status: 'ACTIVE' }]),
}))
vi.mock('@/features/providers/api', async (i) => ({
  ...(await i<typeof import('@/features/providers/api')>()),
  fetchProviders: vi.fn(async () => [provider, { id: 'prov_2', name: 'Hospital', status: 'ACTIVE' }]),
}))
vi.mock('@/features/members/api', async (i) => ({
  ...(await i<typeof import('@/features/members/api')>()),
  fetchMemberDirectory: vi.fn(async () => [
    { id: 'mem_1', fullName: 'Test Member' },
    { id: 'mem_2', fullName: 'Second Member' },
    { id: 'mem_3', fullName: 'Third Member' },
  ]),
}))

let latest: ReturnType<typeof useDashboardData> | null = null
function Probe() {
  latest = useDashboardData()
  return <div data-testid="probe" />
}

async function renderAndSettle(role: Parameters<typeof setRole>[0]) {
  setRole(role)
  renderWithProviders(<Probe />)
  await waitFor(() => {
    expect(latest).not.toBeNull()
    expect(latest!.claimsPending).toBe(false)
    expect(latest!.paPending).toBe(false)
  }, { timeout: 15000 })
  return latest!
}

describe('useDashboardData', () => {
  it('covers staff operations queries for PLATFORM_ADMIN', async () => {
    const data = await renderAndSettle('PLATFORM_ADMIN')
    await waitFor(() => {
      expect(data.openClaims.length).toBeGreaterThan(0)
      expect(data.flaggedClaims.length).toBeGreaterThan(0)
      expect(data.openPriorAuths.length).toBeGreaterThan(0)
      expect(data.openUwCases.length).toBeGreaterThan(0)
      expect(data.openInvestigations.length).toBeGreaterThan(0)
      expect(data.openQuotes.length).toBe(1)
      expect(data.pendingAgents.length).toBe(1)
      expect(data.draftProducts.length).toBe(1)
      expect(data.pendingProviders.length).toBe(1)
      expect(data.renewalBuckets.length).toBeGreaterThan(0)
    }, { timeout: 15000 })
    // exercise label helpers
    expect(data.memberLabel('mem_1')).toBe('Test Member')
    expect(data.memberLabel('unknown')).toBe('unknown')
    expect(data.memberText('mem_1')).toBe('Member Test Member')
    expect(data.productLabel('prod_1')).toBe('Gold Health (GLD)')
    expect(data.productLabel('missing')).toBe('missing')
    expect(data.claimsStatusSlices.length).toBeGreaterThan(0)
    expect(data.paStatusSlices.length).toBeGreaterThan(0)
    expect(data.investigationStatusSlices.length).toBeGreaterThan(0)
    expect(data.agentStatusSlices.length).toBeGreaterThan(0)
    expect(data.productStatusSlices.length).toBeGreaterThan(0)
    expect(data.providerStatusSlices.length).toBeGreaterThan(0)
    expect(screen.getByTestId('probe')).toBeTruthy()
  })

  it('handles cases and investigations without a member id', async () => {
    const { listUnderwritingCases } = await import('@/features/underwriting/api')
    const { listInvestigations } = await import('@/features/investigations/api')
    vi.mocked(listUnderwritingCases).mockResolvedValueOnce([{ ...uwCase, memberId: null }] as never)
    vi.mocked(listInvestigations).mockResolvedValueOnce([{ ...investigation, memberId: null }] as never)
    const data = await renderAndSettle('PLATFORM_ADMIN')
    await waitFor(() => {
      expect(data.openUwCases.length).toBe(1)
      expect(data.openInvestigations.length).toBe(1)
    }, { timeout: 15000 })
  })

  it('covers self-service queries for POLICYHOLDER', async () => {
    const data = await renderAndSettle('POLICYHOLDER')
    await waitFor(() => {
      expect(data.activeCoverages.length).toBe(1)
      expect(data.unreadNotices.length).toBe(1)
      expect(data.pendingPayments.length).toBe(1)
      expect(data.eligible).toBe(true)
    }, { timeout: 15000 })
    // self path: memberText without "Member" prefix; memberLabel falls back to self profile
    expect(data.memberText('mem_1')).toBe('Test Member')
    expect(data.isSelf).toBe(true)
    expect(data.canFinance).toBe(false)
    expect(data.canUnderwrite).toBe(false)
  })
})
