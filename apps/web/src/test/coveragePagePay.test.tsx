import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CoveragePage } from '@/features/coverage/CoveragePage'
import { renderWithProviders, setRole } from './helpers'

const baseCoverage = {
  id: 'cov_1',
  memberId: 'mem_1',
  productId: 'prod_1',
  productName: 'Gold Health',
  planVersionId: 'pv_1',
  planVersion: 1,
  coverageType: 'INDIVIDUAL',
  status: 'ACTIVE',
  coverageStart: '2025-01-01',
  coverageEnd: '2099-01-01',
  premium: {
    basePremiumPaise: 400000,
    ageLoadingPaise: 0,
    dependentLoadingPaise: 0,
    subtotalPaise: 400000,
    floaterDiscountPaise: 0,
    taxablePaise: 400000,
    gstBps: 1800,
    gstPaise: 72000,
    totalPremiumPaise: 472000,
  },
  members: [
    {
      memberRef: 'mem_1',
      fullName: 'Test Member',
      relationship: 'SELF',
      dateOfBirth: '1990-01-01',
      age: 35,
      premiumPaise: 472000,
    },
  ],
}

const paidCoverage = { ...baseCoverage, id: 'cov_paid' }
const pendingCoverage = { ...baseCoverage, id: 'cov_pending' }
const openCoverage = { ...baseCoverage, id: 'cov_open' }

vi.mock('@/features/coverage/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/coverage/api')>()
  return {
    ...actual,
    fetchMyCoverages: vi.fn(async () => [paidCoverage, pendingCoverage, openCoverage]),
    fetchMyEligibility: vi.fn(async () => ({
      eligible: true,
      memberId: 'mem_1',
      productId: 'prod_1',
      coverages: [paidCoverage],
    })),
    fetchMemberEligibility: vi.fn(async () => ({ eligible: false, coverages: [] })),
    fetchDueRenewals: vi.fn(async () => []),
    fetchRenewalNotices: vi.fn(async () => []),
    markRenewalNoticeRead: vi.fn(async () => null),
    fetchRenewalPreview: vi.fn(async () => null),
    renewCoverage: vi.fn(async () => openCoverage),
    cancelCoverage: vi.fn(async () => openCoverage),
    reinstateCoverage: vi.fn(async () => openCoverage),
  }
})

vi.mock('@/features/payments/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/payments/api')>()
  return {
    ...actual,
    listPayments: vi.fn(async () => [
      {
        id: 'pay_1',
        coverageId: 'cov_paid',
        status: 'SUCCEEDED',
        kind: 'PREMIUM',
        amountPaise: 472000,
      },
      {
        id: 'pay_2',
        coverageId: 'cov_pending',
        status: 'PENDING',
        kind: 'PREMIUM',
        amountPaise: 472000,
      },
    ]),
    fetchPaymentProviderConfig: vi.fn(async () => ({
      provider: 'mock',
      publicKey: null,
      mode: 'sandbox',
    })),
  }
})

vi.mock('@/features/products/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/products/api')>()
  return {
    ...actual,
    fetchProducts: vi.fn(async () => [
      {
        id: 'prod_1',
        code: 'GOLD',
        name: 'Gold Health',
        description: null,
        coverageType: 'INDIVIDUAL',
        sumInsured: 500000,
        deductible: 0,
        status: 'ACTIVE',
        createdAt: '2025-01-01T00:00:00.000Z',
        updatedAt: '2025-01-01T00:00:00.000Z',
      },
    ]),
    fetchPlanVersions: vi.fn(async () => []),
  }
})

describe('CoveragePage premium payment flow', () => {
  it('shows payment states and opens/closes the premium payment dialog', async () => {
    setRole('POLICYHOLDER')
    renderWithProviders(<CoveragePage />)

    expect((await screen.findAllByText('Gold Health')).length).toBeGreaterThan(0)
    expect(await screen.findByText('Paid')).toBeTruthy()
    expect(screen.getByText('Payment pending')).toBeTruthy()

    const payButtons = screen.getAllByRole('button', { name: 'Pay premium' })
    expect(payButtons).toHaveLength(1)
    fireEvent.click(payButtons[0]!)

    // PremiumPaymentDialog lazy-loads and renders its payment UI.
    const dialog = await screen.findByRole('dialog', {}, { timeout: 8000 })
    expect(
      await within(dialog).findByRole('button', { name: /Pay ₹/ }, { timeout: 8000 }),
    ).toBeTruthy()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})
