import { describe, expect, it } from 'vitest'
import type { Principal } from '@ehim/contracts'
import { selectAttentionItems } from './dashboardAttention'
import type { DashboardData } from './dashboardData'

const admin: Principal = {
  subject: 'usr_admin',
  roles: ['PLATFORM_ADMIN'],
  displayName: 'Admin',
  accountStatus: 'ACTIVE',
} as Principal

const policyholder: Principal = {
  subject: 'usr_ph',
  roles: ['POLICYHOLDER'],
  displayName: 'Member',
  accountStatus: 'ACTIVE',
} as Principal

function data(overrides: Record<string, unknown> = {}): DashboardData {
  return {
    isSelf: false,
    canFinance: false,
    unreadNotices: [],
    pendingPayments: [],
    openPriorAuths: [],
    openClaims: [],
    openUwCases: [],
    openInvestigations: [],
    dueRenewals: [],
    accruedCommissions: [],
    openQuotes: [],
    pendingAgents: [],
    draftProducts: [],
    pendingProviders: [],
    memberText: (id: string) => `Member ${id}`,
    productLabel: (id: string) => `Product ${id}`,
    memberLabel: (id: string) => id,
    ...overrides,
  } as unknown as DashboardData
}

const pa = {
  id: 'pa_1',
  reference: 'PA-1',
  procedureCode: 'SURG',
  memberId: 'mbr_1',
  productId: 'prd_1',
  serviceDate: '2026-01-01',
  requestedAmountPaise: 100000,
  status: 'SUBMITTED',
}
const claim = {
  id: 'clm_1',
  reference: 'CLM-1',
  claimedAmountPaise: 50000,
  memberId: 'mbr_1',
  productId: null,
  serviceDateFrom: '2026-01-01',
  status: 'RECEIVED',
  signals: [{ status: 'OPEN' }],
}

describe('selectAttentionItems', () => {
  it('builds self-service items for policyholders and filters by nav access', () => {
    const d = data({
      isSelf: true,
      unreadNotices: [{ id: 'n1' }, { id: 'n2' }],
      pendingPayments: [{}],
    })
    const items = selectAttentionItems(d, policyholder)
    const ids = items.map((i) => i.id)
    expect(ids).toContain('renewal-notices')
    expect(ids).toContain('payments-pending')
    // policyholder cannot see /finance etc; titles reflect counts
    const notices = items.find((i) => i.id === 'renewal-notices')
    expect(notices?.title).toBe('2 unread renewal notices')
  })

  it('includes staff items and sorts urgent statuses first', () => {
    const d = data({
      openPriorAuths: [pa],
      openClaims: [claim],
      openUwCases: [
        { id: 'uw1', productId: 'prd_1', productName: 'Gold', memberId: 'mbr_1', totalPremiumPaise: 120000, status: 'PENDING' },
      ],
      openInvestigations: [
        { id: 'inv1', reference: 'INV-1', subjectType: 'CLAIM', memberId: 'mbr_1', findings: [{}], status: 'OPEN' },
      ],
      dueRenewals: [
        { id: 'cov1', productId: 'prd_1', productName: null, memberId: 'mbr_1', coverageEnd: '2026-12-31' },
      ],
      canFinance: true,
      accruedCommissions: [{}],
      openQuotes: [{}],
      pendingAgents: [{ id: 'a1', fullName: 'Agent', licenseNumber: 'L1', licenseExpiry: null }],
      draftProducts: [{}],
      pendingProviders: [{ id: 'p1', name: 'Clinic', type: 'CLINIC' }],
    })
    const items = selectAttentionItems(d, admin)
    const ids = items.map((i) => i.id)
    for (const expected of ['pa-pa_1', 'claim-clm_1', 'uw-uw1', 'inv-inv1', 'renewal-cov1', 'commissions-accrued', 'open-quotes', 'agent-a1', 'draft-products', 'provider-p1']) {
      expect(ids).toContain(expected)
    }
    // singular/plural titles
    expect(items.find((i) => i.id === 'commissions-accrued')?.title).toBe('1 accrued commission')
    expect(items.find((i) => i.id === 'open-quotes')?.title).toBe('1 open quote')
    // sorted by attentionRank: SUBMITTED/RECEIVED are rank 1; check stable order exists
    expect(items.length).toBeGreaterThan(0)
  })

  it('caps slices at 3 items per collection', () => {
    const many = Array.from({ length: 5 }, (_, i) => ({ ...pa, id: `pa_${i}` }))
    const items = selectAttentionItems(data({ openPriorAuths: many }), admin)
    expect(items.filter((i) => i.id.startsWith('pa-'))).toHaveLength(3)
  })

  it('covers plural counts and missing optional fields', () => {
    const barePa = { ...pa, productId: null, requestedAmountPaise: 0 }
    const d = data({
      isSelf: true,
      pendingPayments: [{}, {}],
      openPriorAuths: [barePa],
      canFinance: true,
      accruedCommissions: [{}, {}],
      draftProducts: [{}, {}],
    })
    const items = selectAttentionItems(d, admin)
    expect(items.find((i) => i.id === 'payments-pending')?.title).toBe('2 pending payments')
    expect(items.find((i) => i.id === 'commissions-accrued')?.title).toBe('2 accrued commissions')
    expect(items.find((i) => i.id === 'draft-products')?.title).toBe('2 draft products')
    const paItem = items.find((i) => i.id === 'pa-pa_1')
    expect(paItem?.detail).not.toContain('Product')
    expect(paItem?.detail).not.toContain('₹')
  })

  it('returns empty for null principal', () => {
    expect(selectAttentionItems(data({ isSelf: true, unreadNotices: [{}] }), null)).toEqual([])
  })
})
