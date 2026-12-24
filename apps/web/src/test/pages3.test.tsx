import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { PlatformRole } from '@ehim/contracts'
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider'
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs'
import { MemoryRouter } from 'react-router'
import { Suspense } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/features/auth/authStore'
import { ToastProvider } from '@/shared/components/Toast'
import { ClaimsPage } from '@/features/claims/ClaimsPage'
import { fetchReviewQueue } from '@/features/claims/api'
import { InvestigationsPage } from '@/features/investigations/InvestigationsPage'
import { listInvestigations } from '@/features/investigations/api'
import { WorkflowsPage } from '@/features/workflows/WorkflowsPage'
import { PaymentsPage } from '@/features/payments/PaymentsPage'
import { QuotePage } from '@/features/quotes/QuotePage'
import { UnderwritingPage } from '@/features/underwriting/UnderwritingPage'
import { listUnderwritingCases } from '@/features/underwriting/api'
import { MemberProfilePage } from '@/features/members/MemberProfilePage'
import { AdminUsersPage } from '@/features/admin/AdminUsersPage'
import { AuditEventsPage } from '@/features/admin/AuditEventsPage'
import { AgentsPage } from '@/features/agents/AgentsPage'
import { FinancePage } from '@/features/finance/FinancePage'
import { ProductsPage } from '@/features/products/ProductsPage'

const memberProfile = {
  id: 'mem_1',
  userId: 'usr_1',
  fullName: 'Test Member',
  dateOfBirth: '1990-01-01',
  gender: 'FEMALE',
  phone: '9876543210',
  email: 'member@example.com',
  address: null,
  status: 'ACTIVE',
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
}

vi.mock('@/features/claims/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/claims/api')>()
  return {
    ...actual,
    fetchMyClaims: vi.fn(async () => []),
    fetchMyPriorAuthorizations: vi.fn(async () => []),
    fetchReviewQueue: vi.fn(async () => ({ priorAuthorizations: [], claims: [] })),
    fetchCoverageClaimSummary: vi.fn(async () => null),
  }
})

vi.mock('@/features/investigations/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/investigations/api')>()
  return { ...actual, listInvestigations: vi.fn(async () => []) }
})

vi.mock('@/features/workflows/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/workflows/api')>()
  return {
    ...actual,
    listWorkflowRuns: vi.fn(async () => []),
    triggerWorkflowRun: vi.fn(async () => ({ run: { id: 'run_1', status: 'COMPLETED' } })),
  }
})

vi.mock('@/features/payments/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/payments/api')>()
  return { ...actual, listPayments: vi.fn(async () => []) }
})

vi.mock('@/features/quotes/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/quotes/api')>()
  return {
    ...actual,
    fetchMyProfile: vi.fn(async () => memberProfile),
    fetchMyDependents: vi.fn(async () => []),
    fetchQuotes: vi.fn(async () => []),
    fetchQuote: vi.fn(async () => null),
    fetchActiveProducts: vi.fn(async () => []),
    createQuote: vi.fn(async () => null),
  }
})

vi.mock('@/features/underwriting/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/underwriting/api')>()
  return { ...actual, listUnderwritingCases: vi.fn(async () => []) }
})

vi.mock('@/features/members/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/members/api')>()
  return {
    ...actual,
    fetchMemberProfile: vi.fn(async () => memberProfile),
    fetchDependents: vi.fn(async () => []),
    fetchMemberDirectory: vi.fn(async () => []),
    fetchMemberProfileById: vi.fn(async () => memberProfile),
    fetchMemberDependentsById: vi.fn(async () => []),
    searchMembers: vi.fn(async () => []),
  }
})

vi.mock('@/features/admin/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/admin/api')>()
  return {
    ...actual,
    fetchAdminUsers: vi.fn(async () => []),
    fetchAuditEvents: vi.fn(async () => []),
    fetchAdminPing: vi.fn(async () => ({ status: 'ok' })),
    approveAdminUser: vi.fn(async () => null),
    rejectAdminUser: vi.fn(async () => null),
    provisionAdminUser: vi.fn(async () => null),
    fetchUserKycDocuments: vi.fn(async () => []),
  }
})

vi.mock('@/features/agents/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/agents/api')>()
  return {
    ...actual,
    listAgents: vi.fn(async () => []),
    getMyAgent: vi.fn(async () => null),
    fetchMyAgentAssignment: vi.fn(async () => ({ memberId: null, agent: null })),
  }
})

vi.mock('@/features/finance/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/finance/api')>()
  return {
    ...actual,
    listCommissionRules: vi.fn(async () => []),
    listCommissions: vi.fn(async () => ({ entries: [] })),
    listFinanceExports: vi.fn(async () => []),
    getFinanceReport: vi.fn(async () => ({
      reportType: 'coverage',
      generatedAt: '2026-01-01T00:00:00.000Z',
      rows: [],
    })),
    exportFinanceReport: vi.fn(async () => null),
  }
})

vi.mock('@/features/products/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/products/api')>()
  return { ...actual, fetchProducts: vi.fn(async () => []) }
})

vi.mock('@/features/providers/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/providers/api')>()
  return { ...actual, fetchProviders: vi.fn(async () => []) }
})

vi.mock('@/features/auth/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/auth/api')>()
  return {
    ...actual,
    fetchUserDirectory: vi.fn(async () => []),
    fetchMe: vi.fn(async () => ({
      subject: 'usr_1',
      roles: ['PLATFORM_ADMIN'],
      displayName: 'Admin',
      jurisdiction: 'IN',
      mfaEnabled: false,
      accountStatus: 'ACTIVE',
      emailVerified: true,
    })),
    logout: vi.fn(async () => undefined),
    refreshSession: vi.fn(async () => null),
  }
})

vi.mock('@/features/coverage/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/coverage/api')>()
  return { ...actual, fetchRenewalNotices: vi.fn(async () => []) }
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
  vi.unstubAllEnvs()
  useAuthStore.setState({ accessToken: null, principal: null, isHydrating: false })
})

describe('feature pages smoke render', () => {
  it('renders ClaimsPage for CLAIMS_ANALYST', async () => {
    setRole('CLAIMS_ANALYST')
    renderPage(<ClaimsPage />)
    expect(await screen.findAllByText(/claim/i)).not.toHaveLength(0)
  })

  it('renders InvestigationsPage for CLAIMS_ANALYST', async () => {
    setRole('CLAIMS_ANALYST')
    renderPage(<InvestigationsPage />)
    expect(await screen.findAllByText(/investigation/i)).not.toHaveLength(0)
  })

  it('renders WorkflowsPage for PLATFORM_ADMIN', async () => {
    setRole('PLATFORM_ADMIN')
    renderPage(<WorkflowsPage />)
    expect(await screen.findAllByText(/workflow|automation/i)).not.toHaveLength(0)
  })

  it('renders PaymentsPage for PLATFORM_ADMIN', async () => {
    setRole('PLATFORM_ADMIN')
    renderPage(<PaymentsPage />)
    expect(await screen.findAllByText(/payment/i)).not.toHaveLength(0)
  })

  it('renders QuotePage for POLICYHOLDER', async () => {
    setRole('POLICYHOLDER')
    renderPage(<QuotePage />)
    expect(await screen.findAllByText(/quote/i)).not.toHaveLength(0)
  })

  it('renders UnderwritingPage for UNDERWRITER', async () => {
    setRole('UNDERWRITER')
    renderPage(<UnderwritingPage />)
    expect(await screen.findAllByText(/underwriting|case/i)).not.toHaveLength(0)
  })

  it('renders MemberProfilePage for POLICYHOLDER', async () => {
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({ documents: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    ))
    setRole('POLICYHOLDER')
    renderPage(<MemberProfilePage />)
    expect(await screen.findAllByText(/Test Member/)).not.toHaveLength(0)
    fireEvent.click(await screen.findByText('My coverages'))
    fireEvent.click(await screen.findByText('Security & sessions'))
  })

  it('renders AdminUsersPage for PLATFORM_ADMIN', async () => {
    setRole('PLATFORM_ADMIN')
    renderPage(<AdminUsersPage />)
    expect(await screen.findAllByText(/user|admin/i)).not.toHaveLength(0)
  })

  it('renders AuditEventsPage for PLATFORM_ADMIN', async () => {
    setRole('PLATFORM_ADMIN')
    renderPage(<AuditEventsPage />)
    expect(await screen.findByText('Security event stream')).toBeTruthy()
  })

  it('renders AgentsPage for PLATFORM_ADMIN', async () => {
    setRole('PLATFORM_ADMIN')
    renderPage(<AgentsPage />)
    expect(await screen.findAllByText(/agent/i)).not.toHaveLength(0)
  })

  it('renders FinancePage for PLATFORM_ADMIN', async () => {
    setRole('PLATFORM_ADMIN')
    renderPage(<FinancePage />)
    expect(await screen.findAllByText(/finance|commission|ledger|report/i)).not.toHaveLength(0)
  })

  it('shows the restricted notice on FinancePage for other roles', async () => {
    setRole('POLICYHOLDER')
    renderPage(<FinancePage />)
    expect(await screen.findByText(/does not have access to finance/i)).toBeTruthy()
  })

  it('opens each FinancePage tab to render lazy panels', { timeout: 30000 }, async () => {
    setRole('PLATFORM_ADMIN')
    renderPage(<FinancePage />)
    expect((await screen.findAllByText('Commission rules', {}, { timeout: 15000 })).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('tab', { name: 'Commission ledger' }))
    expect(await screen.findByText(/Accrued commission entries/, {}, { timeout: 15000 })).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Reports' }))
    expect(await screen.findByText('Operational reports', {}, { timeout: 15000 })).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Export history' }))
    expect(await screen.findByText('Report export history', {}, { timeout: 15000 })).toBeTruthy()
  })

  it('opens the new-product dialog on ProductsPage', async () => {
    setRole('UNDERWRITER')
    renderPage(<ProductsPage />)
    const button = await screen.findByRole('button', { name: /new health plan/i })
    fireEvent.click(button)
    expect(await screen.findByRole('dialog')).toBeTruthy()
  })

  it('renders QuoteComposer inline for POLICYHOLDER', async () => {
    setRole('POLICYHOLDER')
    renderPage(<QuotePage />)
    expect(await screen.findAllByText(/quote|member|product|premium/i)).not.toHaveLength(0)
  })

  it('opens the new-investigation dialog on InvestigationsPage', async () => {
    setRole('CLAIMS_ANALYST')
    renderPage(<InvestigationsPage />)
    const buttons = await screen.findAllByRole('button')
    const trigger = buttons.find((b) => /new investigation|create investigation|investigate/i.test(b.textContent ?? ''))
    if (trigger) {
      fireEvent.click(trigger)
      await screen.findAllByText(/investigation|subject|claim/i)
    }
  })

  it('renders claim and PA forms for a submitting POLICYHOLDER', async () => {
    setRole('POLICYHOLDER')
    renderPage(<ClaimsPage />)
    expect(await screen.findByText('Prior-authorization requests')).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: /Claims/ }))
    expect(await screen.findByText('Medical claims')).toBeTruthy()
  })

  it('renders review queue rows for CLAIMS_ANALYST', async () => {
    vi.mocked(fetchReviewQueue).mockResolvedValue({
      priorAuthorizations: [
        {
          id: 'pa_1',
          reference: 'PA-100',
          memberId: 'mem_1',
          productId: 'prod_1',
          status: 'SUBMITTED',
          procedureCode: 'PROC-1',
          requestedAmountPaise: 50000,
          serviceDate: '2025-06-10',
          createdAt: '2025-06-01T00:00:00.000Z',
          updatedAt: '2025-06-01T00:00:00.000Z',
        },
      ],
      claims: [
        {
          id: 'clm_1',
          reference: 'CLM-100',
          memberId: 'mem_1',
          productId: 'prod_1',
          status: 'SUBMITTED',
          claimedAmountPaise: 100000,
          serviceDateFrom: '2025-06-01',
          serviceDateTo: '2025-06-05',
          signals: [],
          createdAt: '2025-06-01T00:00:00.000Z',
          updatedAt: '2025-06-01T00:00:00.000Z',
        },
      ],
    } as never)
    setRole('CLAIMS_ANALYST')
    renderPage(<ClaimsPage />)
    fireEvent.click(await screen.findByRole('tab', { name: /Review queue/ }))
    expect(await screen.findAllByText(/PA-100|CLM-100/)).not.toHaveLength(0)
  })

  it('opens InvestigationDetail when a row is clicked', async () => {
    vi.mocked(listInvestigations).mockResolvedValue([
      {
        id: 'inv_1',
        reference: 'INV-1',
        status: 'OPEN',
        subjectType: 'CLAIM',
        subjectId: 'clm_1',
        memberId: 'mem_1',
        providerId: null,
        assignedTo: null,
        recommendation: 'INVESTIGATE',
        findings: [],
        statusHistory: [],
        createdAt: '2025-06-01T00:00:00.000Z',
        updatedAt: '2025-06-01T00:00:00.000Z',
      },
    ] as never)
    setRole('CLAIMS_ANALYST')
    renderPage(<InvestigationsPage />)
    fireEvent.click(await screen.findByText('INV-1'))
    expect(await screen.findAllByText(/finding|recommendation|investigation/i)).not.toHaveLength(0)
  })

  it('opens CaseDetail when a case row is clicked', async () => {
    vi.mocked(listUnderwritingCases).mockResolvedValue([
      {
        id: 'uw_1',
        status: 'PENDING_REVIEW',
        memberId: 'mem_1',
        memberName: 'Test Member',
        productId: 'prod_1',
        productName: 'Gold Health',
        coverageType: 'INPATIENT',
        planVersion: 'v1',
        totalPremiumPaise: 500000,
        members: [{ memberId: 'mem_1', displayName: 'Test Member', relationship: 'SELF' }],
        agentName: 'Agent One',
        createdAt: '2025-05-01T00:00:00.000Z',
        updatedAt: '2025-05-01T00:00:00.000Z',
      },
    ] as never)
    setRole('UNDERWRITER')
    renderPage(<UnderwritingPage />)
    const memberText = await screen.findAllByText(/Test Member/)
    fireEvent.click(memberText[0])
    await screen.findAllByText(/underwriting|case|decision|member|premium/i)
  })

  it('renders the QuoteComposer for POLICYHOLDER', async () => {
    const { fetchMyAgentAssignment } = await import('@/features/agents/api')
    vi.mocked(fetchMyAgentAssignment).mockResolvedValue({
      memberId: 'mem_1',
      agent: { id: 'agt_1', fullName: 'Agent One' },
    } as never)
    setRole('POLICYHOLDER')
    renderPage(<QuotePage />)
    expect(await screen.findByText('Quote builder')).toBeTruthy()
  })
})
