import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import type { PlatformRole } from '@ehim/contracts'
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider'
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs'
import { MemoryRouter } from 'react-router'
import { Suspense } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/features/auth/authStore'
import { ToastProvider } from '@/shared/components/Toast'
import { CoveragePage } from '@/features/coverage/CoveragePage'
import { ProductsPage } from '@/features/products/ProductsPage'
import { ProvidersPage } from '@/features/providers/ProvidersPage'
import { SecurityPage } from '@/features/auth/SecurityPage'
import { LoginPage } from '@/features/auth/LoginPage'

vi.mock('@/features/coverage/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/coverage/api')>()
  const coverage = {
    id: 'cov_1',
    memberId: 'mem_1',
    productId: 'prod_1',
    planVersionId: 'pv_1',
    coverageType: 'INPATIENT',
    status: 'ACTIVE',
    coverageStart: '2025-01-01',
    coverageEnd: '2026-01-01',
    planVersion: 'v1',
    premium: { totalPremiumPaise: 500000, currency: 'INR' },
    productName: 'Gold Health',
    members: [{ memberId: 'mem_1', displayName: 'Test Member', relationship: 'SELF' }],
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
  }
  return {
    ...actual,
    fetchMyCoverages: vi.fn(async () => [coverage]),
    fetchMyEligibility: vi.fn(async () => ({
      eligible: true,
      memberId: 'mem_1',
      productId: 'prod_1',
      coverages: [coverage],
    })),
    fetchMemberEligibility: vi.fn(async () => ({
      eligible: true,
      memberId: 'mem_1',
      productId: 'prod_1',
      coverages: [coverage],
    })),
    fetchDueRenewals: vi.fn(async () => [coverage]),
    fetchRenewalNotices: vi.fn(async () => []),
    markRenewalNoticeRead: vi.fn(async () => null),
    fetchRenewalPreview: vi.fn(async () => null),
    renewCoverage: vi.fn(async () => coverage),
  }
})

vi.mock('@/features/payments/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/payments/api')>()
  return { ...actual, listPayments: vi.fn(async () => []) }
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
        status: 'PUBLISHED',
        coverageTypes: ['INPATIENT'],
        description: 'Comprehensive cover',
        sumInsured: 500000,
        deductible: 0,
        benefits: [],
        createdAt: '2025-01-01T00:00:00.000Z',
        updatedAt: '2025-01-01T00:00:00.000Z',
      },
    ]),
    fetchPlanVersions: vi.fn(async () => [
      {
        id: 'pv_1',
        productId: 'prod_1',
        version: 'v1',
        status: 'PUBLISHED',
        effectiveFrom: '2025-01-01',
        effectiveTo: null,
        basePremiumPaise: 500000,
        premiumRules: {
          basePremiumPaise: 500000,
          gstBps: 1800,
          familyFloaterDiscountBps: 0,
          ageBandLoadings: [],
          dependentLoadings: [],
        },
        createdAt: '2025-01-01T00:00:00.000Z',
        updatedAt: '2025-01-01T00:00:00.000Z',
      },
    ]),
  }
})

vi.mock('@/features/providers/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/providers/api')>()
  return {
    ...actual,
    fetchProviders: vi.fn(async () => [
      {
        id: 'prv_1',
        name: 'City Hospital',
        type: 'HOSPITAL',
        status: 'ACTIVE',
        createdAt: '2025-01-01T00:00:00.000Z',
        updatedAt: '2025-01-01T00:00:00.000Z',
      },
    ]),
    fetchMyProviderOrganization: vi.fn(async () => null),
  }
})

vi.mock('@/features/auth/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/auth/api')>()
  return {
    ...actual,
    fetchMe: vi.fn(async () => ({
      subject: 'usr_agent',
      roles: ['AGENT'],
      displayName: 'Test Agent',
      jurisdiction: 'IN',
      mfaEnabled: false,
      accountStatus: 'ACTIVE',
      emailVerified: true,
    })),
    fetchAuthSessions: vi.fn(async () => [
      {
        id: 'ses_1',
        createdAt: '2026-01-01T00:00:00.000Z',
        expiresAt: '2026-01-08T00:00:00.000Z',
        userAgent: 'vitest',
        ipAddress: '127.0.0.1',
        isCurrent: true,
      },
    ]),
    beginMfaEnrollment: vi.fn(async () => ({
      secret: 'ABCDEFGHIJKLMNOP',
      otpauthUrl: 'otpauth://totp/test',
    })),
    confirmMfaEnrollment: vi.fn(async () => ({ mfaEnabled: true })),
    revokeAuthSession: vi.fn(async () => undefined),
    login: vi.fn(async () => ({
      accessToken: 'token',
      refreshToken: 'refresh',
      expiresIn: 900,
      principal: { subject: 'usr_1', roles: ['POLICYHOLDER'], displayName: 'Test' },
    })),
    verifyMfaLogin: vi.fn(async () => null),
  }
})

function setRole(role: PlatformRole) {
  useAuthStore.setState({
    accessToken: 'test-token',
    principal: {
      subject: `usr_${role.toLowerCase()}`,
      roles: [role],
      displayName: `Test ${role}`,
      accountStatus: 'ACTIVE',
    },
    isHydrating: false,
  })
}

function renderPage(ui: React.ReactNode) {
  return render(
    <LocalizationProvider dateAdapter={AdapterDayjs}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ToastProvider>
          <MemoryRouter>
            <Suspense fallback={null}>{ui}</Suspense>
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>
    </LocalizationProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useAuthStore.setState({ accessToken: null, principal: null, isHydrating: false })
})

describe('feature pages', () => {
  it('renders CoveragePage for POLICYHOLDER with coverages and eligibility', async () => {
    setRole('POLICYHOLDER')
    renderPage(<CoveragePage />)
    expect(await screen.findByText('Gold Health')).toBeTruthy()
    expect(screen.getByText(/Eligible/)).toBeTruthy()
  })

  it('renders CoveragePage staff workspace for PLATFORM_ADMIN', async () => {
    setRole('PLATFORM_ADMIN')
    renderPage(<CoveragePage />)
    expect(await screen.findByText(/coverage eligibility/i)).toBeTruthy()
  })

  it('renders ProductsPage catalogue with a published product', async () => {
    setRole('POLICYHOLDER')
    renderPage(<ProductsPage />)
    expect(await screen.findByText('Gold Health')).toBeTruthy()
  })

  it('renders ProvidersPage directory for PLATFORM_ADMIN', async () => {
    setRole('PLATFORM_ADMIN')
    renderPage(<ProvidersPage />)
    expect(await screen.findByText('City Hospital')).toBeTruthy()
  })

  it('renders SecurityPage MFA enrollment flow', async () => {
    setRole('AGENT')
    renderPage(<SecurityPage />)
    expect(await screen.findByRole('button', { name: 'Set up authenticator app' })).toBeTruthy()
    expect(await screen.findByText(/ses_1/)).toBeTruthy()
  })

  it('renders LoginPage sign-in form', async () => {
    renderPage(<LoginPage />)
    expect(await screen.findByRole('button', { name: /sign in/i })).toBeTruthy()
  })
})
