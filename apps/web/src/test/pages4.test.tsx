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
import { RegisterPage } from '@/features/auth/RegisterPage'
import { VerifyEmailPage } from '@/features/auth/VerifyEmailPage'
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage'
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage'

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

vi.mock('@/features/coverage/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/coverage/api')>()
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
    renewCoverage: vi.fn(async () => coverage),
    cancelCoverage: vi.fn(async () => coverage),
    reinstateCoverage: vi.fn(async () => coverage),
    fetchRenewalPreview: vi.fn(async () => null),
  }
})

vi.mock('@/features/members/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/members/api')>()
  return {
    ...actual,
    searchMembers: vi.fn(async () => []),
    fetchMemberDirectory: vi.fn(async () => []),
    fetchMemberProfile: vi.fn(async () => null),
    fetchDependents: vi.fn(async () => []),
    uploadIdentityDocument: vi.fn(async () => null),
    updateMemberProfile: vi.fn(async () => null),
  }
})

vi.mock('@/features/agents/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/agents/api')>()
  return {
    ...actual,
    getMyAgent: vi.fn(async () => ({
      id: 'agt_1',
      status: 'ACTIVE',
      reference: 'AGT-1',
      licenseNumber: 'LIC-1',
      licenseExpiry: '2030-01-01',
      territory: 'IN-MH',
      assignedMemberIds: ['mem_1'],
    })),
    fetchMyAgentAssignment: vi.fn(async () => ({ memberId: 'mem_1', agent: { id: 'agt_1' } })),
  }
})

vi.mock('@/features/products/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/products/api')>()
  return { ...actual, fetchProducts: vi.fn(async () => []) }
})

vi.mock('@/features/payments/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/payments/api')>()
  return { ...actual, listPayments: vi.fn(async () => []) }
})

vi.mock('@/features/auth/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/auth/api')>()
  return {
    ...actual,
    register: vi.fn(async () => null),
    verifyEmail: vi.fn(async () => undefined),
    resendEmailVerification: vi.fn(async () => undefined),
    requestPasswordReset: vi.fn(async () => undefined),
    resetPassword: vi.fn(async () => undefined),
    logout: vi.fn(async () => undefined),
    refreshSession: vi.fn(async () => null),
    fetchMe: vi.fn(async () => null),
  }
})

vi.mock('@/features/coverage/consentDocuments', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/coverage/consentDocuments')>()
  return actual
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

function renderPage(ui: React.ReactNode, path = '/') {
  return render(
    <LocalizationProvider dateAdapter={AdapterDayjs}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ToastProvider>
          <MemoryRouter initialEntries={[path]}>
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

describe('coverage workspaces', () => {
  it('renders AgentCoverageWorkspace for AGENT', { timeout: 30000 }, async () => {
    setRole('AGENT')
    renderPage(<CoveragePage />)
    expect(await screen.findAllByText(/coverage|renewal|member/i, {}, { timeout: 15000 })).not.toHaveLength(0)
  })

  it('renders ProviderCoverageWorkspace for PROVIDER_STAFF', { timeout: 30000 }, async () => {
    setRole('PROVIDER_STAFF')
    renderPage(<CoveragePage />)
    expect(await screen.findAllByText(/coverage|verif|patient|member/i, {}, { timeout: 15000 })).not.toHaveLength(0)
  })

  it('renders StaffCoverageWorkspace for UNDERWRITER', { timeout: 30000 }, async () => {
    setRole('UNDERWRITER')
    renderPage(<CoveragePage />)
    expect(await screen.findAllByText(/eligibility|renewal|member/i, {}, { timeout: 15000 })).not.toHaveLength(0)
  })
})

describe('auth pages', () => {
  it('renders RegisterPage', async () => {
    renderPage(<RegisterPage />)
    expect(await screen.findAllByText(/register|sign up|create account/i)).not.toHaveLength(0)
  })

  it('renders VerifyEmailPage', async () => {
    useAuthStore.setState({
      accessToken: 't',
      principal: {
        subject: 'usr_ph',
        roles: ['POLICYHOLDER'],
        displayName: 'Test',
        email: 'test@example.com',
        accountStatus: 'PENDING',
      },
      isHydrating: false,
    })
    renderPage(<VerifyEmailPage />)
    expect(await screen.findAllByText(/verif|email|code/i)).not.toHaveLength(0)
  })

  it('renders ForgotPasswordPage', async () => {
    renderPage(<ForgotPasswordPage />)
    expect(await screen.findAllByText(/password|reset/i)).not.toHaveLength(0)
  })

  it('renders ResetPasswordPage with token', async () => {
    renderPage(<ResetPasswordPage />, '/reset-password?token=abc123')
    expect(await screen.findAllByText(/password|reset/i)).not.toHaveLength(0)
  })
})
