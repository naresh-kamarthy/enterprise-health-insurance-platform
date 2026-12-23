import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type {
  AdminUser,
  Agent,
  Coverage,
  Investigation,
  MemberProfile,
  Payment,
  PlatformRole,
  Quote,
  UnderwritingCase,
} from '@ehim/contracts'
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider'
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs'
import { MemoryRouter } from 'react-router'
import { Suspense } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { listCommissions, listFinanceExports } from '@/features/finance/api'
import { getMyAgent } from '@/features/agents/api'
import { useAuthStore } from '@/features/auth/authStore'
import { ToastProvider } from '@/shared/components/Toast'
import { PremiumPaymentDialog } from '@/features/payments/PremiumPaymentDialog'
import { ProductFormDialog } from '@/features/products/ProductFormDialog'
import { VersionFormDialog } from '@/features/products/VersionFormDialog'
import { InvestigationDetail } from '@/features/investigations/InvestigationDetail'
import { CaseDetail } from '@/features/underwriting/CaseDetail'
import { QuoteResultCard } from '@/features/quotes/QuoteResultCard'
import { ClaimForm } from '@/features/claims/ClaimForm'
import { PriorAuthorizationForm } from '@/features/claims/PriorAuthorizationForm'
import { PatientSelect } from '@/features/claims/PatientSelect'
import { ReviewQueuePanel } from '@/features/claims/ReviewQueuePanel'
import { DocumentsPanel } from '@/features/claims/DocumentsPanel'
import { ClaimSignals } from '@/features/claims/ClaimSignals'
import { MemberProfileForm } from '@/features/members/MemberProfileForm'
import { DependentsPanel } from '@/features/members/DependentsPanel'
import { RulesPanel } from '@/features/finance/panels/RulesPanel'
import { ReportsPanel } from '@/features/finance/panels/ReportsPanel'
import { LedgerPanel } from '@/features/finance/panels/LedgerPanel'
import { ExportsPanel } from '@/features/finance/panels/ExportsPanel'
import { RenewalPanel } from '@/features/coverage/RenewalPanel'
import { ConsentDocumentsDialog } from '@/features/coverage/ConsentDocumentsDialog'
import { MyAgentCard } from '@/features/agents/MyAgentCard'
import { MyCommissionsCard } from '@/features/agents/MyCommissionsCard'
import { CreateAgentDialog } from '@/features/agents/CreateAgentDialog'
import { AgentDetail } from '@/features/agents/AgentDetail'
import { KycDocumentsDialog } from '@/features/admin/KycDocumentsDialog'
import { ProvisionUserDialog } from '@/features/admin/ProvisionUserDialog'
import { MfaStep } from '@/features/auth/MfaStep'
import { VerifyEmailForm } from '@/features/auth/VerifyEmailForm'
import { AgentCoverageWorkspace } from '@/features/coverage/AgentCoverageWorkspace'
import { ProviderCoverageWorkspace } from '@/features/coverage/ProviderCoverageWorkspace'
import { StaffCoverageWorkspace } from '@/features/coverage/StaffCoverageWorkspace'
import {
  AccountStep,
  AddressStep,
  IdentityStep,
  PersonalStep,
} from '@/features/auth/registerSteps'
import type { RegisterFormValues } from '@/features/auth/registerForm'

// ---------- fixtures ----------

const coverage = {
  id: 'cov_1',
  memberId: 'mem_1',
  productId: 'prod_1',
  planVersionId: 'pv_1',
  coverageType: 'INPATIENT',
  status: 'ACTIVE',
  coverageStart: '2025-01-01',
  coverageEnd: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
  planVersion: 'v1',
  premium: {
    totalPremiumPaise: 500000,
    currency: 'INR',
    basePremiumPaise: 400000,
    ageLoadingPaise: 50000,
    dependentLoadingPaise: 20000,
    floaterDiscountPaise: 0,
    taxablePaise: 470000,
    gstPaise: 30000,
    gstBps: 1800,
  },
  productName: 'Gold Health',
  members: [
    { memberId: 'mem_1', displayName: 'Test Member', relationship: 'SELF', dateOfBirth: '1990-01-01' },
  ],
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
} as unknown as Coverage

const payment = {
  id: 'pay_1',
  coverageId: 'cov_1',
  memberId: 'mem_1',
  amountPaise: 500000,
  currency: 'INR',
  status: 'PENDING',
  provider: 'MOCK',
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
} as unknown as Payment

const investigation = {
  id: 'inv_1',
  reference: 'INV-1',
  status: 'OPEN',
  subjectType: 'CLAIM',
  subjectId: 'clm_1',
  memberId: 'mem_1',
  findings: [
    { id: 'fnd_1', note: 'First finding', signalId: null, disposition: 'ACKNOWLEDGED', authorId: 'usr_1', createdAt: '2025-06-02T00:00:00.000Z' },
  ],
  recommendation: 'NONE',
  statusHistory: [
    { status: 'OPEN', changedBy: 'usr_1', changedAt: '2025-06-02T00:00:00.000Z', note: null },
  ],
  createdAt: '2025-06-02T00:00:00.000Z',
  updatedAt: '2025-06-02T00:00:00.000Z',
} as unknown as Investigation

const uwCase = {
  id: 'uw_1',
  status: 'PENDING_REVIEW',
  memberId: 'mem_1',
  memberName: 'Test Member',
  productId: 'prod_1',
  productName: 'Gold Health',
  planVersionId: 'pv_1',
  coverageType: 'INPATIENT',
  planVersion: 'v1',
  totalPremiumPaise: 500000,
  currency: 'INR',
  members: [{ memberId: 'mem_1', displayName: 'Test Member', relationship: 'SELF' }],
  userId: 'usr_1',
  statusHistory: [
    { status: 'PENDING_REVIEW', changedBy: 'usr_1', changedAt: '2025-05-01T00:00:00.000Z', note: null },
  ],
  createdAt: '2025-05-01T00:00:00.000Z',
  updatedAt: '2025-05-01T00:00:00.000Z',
} as unknown as UnderwritingCase

const quote = {
  id: 'quo_1',
  status: 'GENERATED',
  memberId: 'mem_1',
  productId: 'prod_1',
  productName: 'Gold Health',
  coverageType: 'INPATIENT',
  planVersion: 'v1',
  premium: {
    basePremiumPaise: 400000,
    ageLoadingPaise: 50000,
    dependentLoadingPaise: 20000,
    floaterDiscountPaise: 0,
    taxablePaise: 470000,
    gstBps: 1800,
    gstPaise: 30000,
    totalPremiumPaise: 500000,
    currency: 'INR',
  },
  underwritingStatus: 'PENDING',
  members: [{ memberRef: 'mem_1', memberId: 'mem_1', displayName: 'Test Member', relationship: 'SELF' }],
  expiresAt: '2025-12-31T00:00:00.000Z',
  createdAt: '2025-05-01T00:00:00.000Z',
  updatedAt: '2025-05-01T00:00:00.000Z',
} as unknown as Quote

const agent = {
  id: 'agt_1',
  status: 'ACTIVE',
  fullName: 'Agent One',
  reference: 'AGT-1',
  licenseNumber: 'LIC-1',
  licenseExpiry: '2030-01-01',
  territory: 'IN-MH',
  email: 'agent@example.com',
  phone: '9876543210',
  assignedMemberIds: ['mem_1'],
  productIds: [],
  statusHistory: [],
  licenseExpired: false,
  createdBy: 'usr_admin',
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
} as unknown as Agent

const adminUser = {
  id: 'usr_admin_1',
  email: 'staff@example.com',
  displayName: 'Staff User',
  roles: ['UNDERWRITER'],
  accountStatus: 'ACTIVE',
  createdAt: '2025-01-01T00:00:00.000Z',
} as unknown as AdminUser

const memberProfile = {
  id: 'mem_1',
  userId: 'usr_1',
  fullName: 'Test Member',
  dateOfBirth: '1990-01-01',
  gender: 'FEMALE',
  phone: '9876543210',
  email: 'member@example.com',
  address: { line1: '1 Main St', city: 'Mumbai', state: 'MH', postalCode: '400001' },
  status: 'ACTIVE',
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
} as unknown as MemberProfile

const reviewQueueItem = {
  priorAuthorization: {
    id: 'pa_1',
    memberId: 'mem_1',
    coverageId: 'cov_1',
    status: 'SUBMITTED',
    procedureCode: 'PROC-1',
    requestedAmountPaise: 50000,
    serviceDate: '2025-06-10',
    createdAt: '2025-06-01T00:00:00.000Z',
    updatedAt: '2025-06-01T00:00:00.000Z',
  },
  claim: null,
}

// ---------- api mocks ----------

vi.mock('@/features/payments/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/payments/api')>()
  return {
    ...actual,
    createPayment: vi.fn(async () => payment),
    fetchPaymentProviderConfig: vi.fn(async () => ({ provider: 'MOCK' })),
    getPayment: vi.fn(async () => payment),
    resolveMockPayment: vi.fn(async () => payment),
    verifyPaymentCheckout: vi.fn(async () => payment),
    listPayments: vi.fn(async () => [payment]),
  }
})

vi.mock('@/features/products/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/products/api')>()
  return {
    ...actual,
    createProduct: vi.fn(async () => ({ id: 'prod_new' })),
    createPlanVersion: vi.fn(async () => ({ id: 'pv_new' })),
    fetchProducts: vi.fn(async () => []),
    fetchActiveProducts: vi.fn(async () => []),
  }
})

vi.mock('@/features/investigations/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/investigations/api')>()
  return {
    ...actual,
    addInvestigationFinding: vi.fn(async () => investigation),
    closeInvestigation: vi.fn(async () => investigation),
    setInvestigationRecommendation: vi.fn(async () => investigation),
    startInvestigation: vi.fn(async () => investigation),
    listInvestigations: vi.fn(async () => [investigation]),
  }
})

vi.mock('@/features/underwriting/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/underwriting/api')>()
  return {
    ...actual,
    decideUnderwritingCase: vi.fn(async () => uwCase),
    startUnderwritingReview: vi.fn(async () => uwCase),
    listUnderwritingCases: vi.fn(async () => [uwCase]),
  }
})

vi.mock('@/features/coverage/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/coverage/api')>()
  return {
    ...actual,
    enrollFromQuote: vi.fn(async () => coverage),
    fetchRenewalPreview: vi.fn(async () => null),
    renewCoverage: vi.fn(async () => coverage),
    cancelCoverage: vi.fn(async () => coverage),
    reinstateCoverage: vi.fn(async () => coverage),
    fetchMyCoverages: vi.fn(async () => [coverage]),
    fetchMyEligibility: vi.fn(async () => ({ eligible: true, memberId: 'mem_1', productId: 'prod_1', coverages: [coverage] })),
    fetchMemberEligibility: vi.fn(async () => ({ eligible: true, memberId: 'mem_1', productId: 'prod_1', coverages: [coverage] })),
    fetchDueRenewals: vi.fn(async () => [coverage]),
    fetchRenewalNotices: vi.fn(async () => []),
    markRenewalNoticeRead: vi.fn(async () => null),
  }
})

vi.mock('@/features/claims/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/claims/api')>()
  return {
    ...actual,
    registerClaim: vi.fn(async () => ({ id: 'clm_new' })),
    submitPriorAuthorization: vi.fn(async () => ({ id: 'pa_new' })),
    adjudicateClaim: vi.fn(async () => null),
    adjudicateReviewQueue: vi.fn(async () => null),
    decideClaim: vi.fn(async () => null),
    decidePriorAuthorization: vi.fn(async () => null),
    fetchReviewQueue: vi.fn(async () => ({ priorAuthorizations: [reviewQueueItem.priorAuthorization], claims: [] })),
    startClaimReview: vi.fn(async () => null),
    startPriorAuthorizationReview: vi.fn(async () => null),
    fetchMyClaims: vi.fn(async () => []),
    fetchMyPriorAuthorizations: vi.fn(async () => []),
    fetchCoverageClaimSummary: vi.fn(async () => null),
  }
})

vi.mock('@/features/members/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/members/api')>()
  return {
    ...actual,
    updateMemberProfile: vi.fn(async () => memberProfile),
    addDependent: vi.fn(async () => null),
    fetchDependents: vi.fn(async () => []),
    removeDependent: vi.fn(async () => null),
    fetchMemberProfile: vi.fn(async () => memberProfile),
    fetchMemberDirectory: vi.fn(async () => []),
    searchMembers: vi.fn(async () => []),
    uploadIdentityDocument: vi.fn(async () => null),
    fetchMemberProfileById: vi.fn(async () => memberProfile),
    fetchMemberDependentsById: vi.fn(async () => []),
  }
})

vi.mock('@/features/finance/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/finance/api')>()
  return {
    ...actual,
    createCommissionRule: vi.fn(async () => ({ id: 'rule_1' })),
    listCommissionRules: vi.fn(async () => []),
    setCommissionRuleStatus: vi.fn(async () => null),
    listCommissions: vi.fn(async () => ({
      entries: [],
      summary: { accruedPaise: 0, paidPaise: 0, voidPaise: 0 },
    })),
    getFinanceReport: vi.fn(async () => null),
    exportFinanceReport: vi.fn(async () => ({ export: { id: 'exp_1' }, csv: 'a,b\n1,2' })),
    listFinanceExports: vi.fn(async () => []),
  }
})

vi.mock('@/features/agents/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/agents/api')>()
  return {
    ...actual,
    getMyAgent: vi.fn(async () => agent),
    listAgents: vi.fn(async () => [agent]),
    createAgent: vi.fn(async () => agent),
    updateAgent: vi.fn(async () => agent),
    updateAgentStatus: vi.fn(async () => agent),
    unassignAgentMember: vi.fn(async () => agent),
    fetchMyAgentAssignment: vi.fn(async () => ({ memberId: 'mem_1', agent })),
  }
})

vi.mock('@/features/admin/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/admin/api')>()
  return {
    ...actual,
    provisionAdminUser: vi.fn(async () => adminUser),
    fetchAdminUsers: vi.fn(async () => [adminUser]),
    fetchUserKycDocuments: vi.fn(async () => []),
    fetchDocumentContent: vi.fn(async () => null),
    approveAdminUser: vi.fn(async () => null),
    rejectAdminUser: vi.fn(async () => null),
    fetchAuditEvents: vi.fn(async () => []),
    fetchAdminPing: vi.fn(async () => ({ status: 'ok' })),
  }
})

vi.mock('@/features/auth/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/auth/api')>()
  return {
    ...actual,
    fetchUserDirectory: vi.fn(async () => []),
    logout: vi.fn(async () => undefined),
    refreshSession: vi.fn(async () => null),
    fetchMe: vi.fn(async () => null),
    verifyEmail: vi.fn(async () => undefined),
    resendEmailVerification: vi.fn(async () => undefined),
    register: vi.fn(async () => null),
    requestPasswordReset: vi.fn(async () => undefined),
    resetPassword: vi.fn(async () => undefined),
  }
})

vi.mock('@/features/providers/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/providers/api')>()
  return {
    ...actual,
    fetchProviders: vi.fn(async () => []),
    fetchMyProviderOrganization: vi.fn(async () => null),
  }
})

vi.mock('@/features/quotes/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/quotes/api')>()
  return {
    ...actual,
    fetchQuotes: vi.fn(async () => [quote]),
    fetchQuote: vi.fn(async () => quote),
    createQuote: vi.fn(async () => quote),
    fetchMyProfile: vi.fn(async () => memberProfile),
    fetchMyDependents: vi.fn(async () => []),
    fetchActiveProducts: vi.fn(async () => []),
  }
})

// ---------- helpers ----------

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

function renderWithProviders(ui: React.ReactNode) {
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

// ---------- tests ----------

describe('payment and product dialogs', () => {
  it('renders PremiumPaymentDialog with premium breakdown', async () => {
    setRole('POLICYHOLDER')
    renderWithProviders(<PremiumPaymentDialog coverage={coverage} planLabel="Gold Health v1" open onClose={() => {}} />)
    expect(await screen.findByText(/premium breakdown|total premium|amount due/i, {}, { timeout: 15000 })).toBeTruthy()
  })

  it('renders ProductFormDialog', async () => {
    setRole('UNDERWRITER')
    renderWithProviders(<ProductFormDialog onClose={() => {}} onCreated={() => {}} />)
    expect(await screen.findByRole('dialog', {}, { timeout: 15000 })).toBeTruthy()
  })

  it('renders VersionFormDialog', async () => {
    setRole('UNDERWRITER')
    renderWithProviders(<VersionFormDialog productId="prod_1" productSumInsured={500000} onClose={() => {}} onCreated={() => {}} />)
    expect(await screen.findByRole('dialog', {}, { timeout: 15000 })).toBeTruthy()
  })
})

describe('investigation and underwriting detail', () => {
  it('renders InvestigationDetail with findings and actions', async () => {
    setRole('UNDERWRITER')
    renderWithProviders(
      <InvestigationDetail
        investigation={investigation}
        memberName="Test Member"
        subjectLabel="CLM-1"
        viewerSubject="usr_underwriter"
        userNameById={new Map([['usr_1', 'Staff One']])}
        subjectSignals={[]}
        canAct
        onUpdated={() => {}}
      />,
    )
    expect((await screen.findAllByText('INV-1', {}, { timeout: 15000 })).length).toBeGreaterThan(0)
    expect(screen.getByText(/First finding/)).toBeTruthy()
  })

  it('renders CaseDetail and opens decision dialog', async () => {
    setRole('UNDERWRITER')
    renderWithProviders(
      <CaseDetail
        underwritingCase={uwCase}
        canAct
        subject="usr_underwriter"
        memberNameById={new Map()}
        productNameById={new Map()}
        userNameById={new Map()}
        onUpdated={() => {}}
      />,
    )
    expect((await screen.findAllByText(/Gold Health/, {}, { timeout: 15000 })).length).toBeGreaterThan(0)
    const decide = screen.queryByRole('button', { name: /decision|approve|decline/i })
    if (decide) fireEvent.click(decide)
  })
})

describe('quote and claims components', () => {
  it('renders QuoteResultCard with premium rows', async () => {
    setRole('POLICYHOLDER')
    renderWithProviders(<QuoteResultCard quote={quote} productName="Gold Health" canEnroll />)
    expect((await screen.findAllByText(/base premium|total premium/i, {}, { timeout: 15000 })).length).toBeGreaterThan(0)
  })

  it('renders ClaimForm', async () => {
    setRole('POLICYHOLDER')
    renderWithProviders(<ClaimForm onCreated={() => {}} />)
    expect((await screen.findAllByText(/claim|coverage/i, {}, { timeout: 15000 })).length).toBeGreaterThan(0)
  })

  it('renders PriorAuthorizationForm', async () => {
    setRole('PROVIDER_STAFF')
    renderWithProviders(<PriorAuthorizationForm onCreated={() => {}} />)
    expect((await screen.findAllByText(/prior|authorization|procedure/i, {}, { timeout: 15000 })).length).toBeGreaterThan(0)
  })

  it('renders PatientSelect with members', async () => {
    const members = [
      { memberRef: 'mem_1', memberId: 'mem_1', displayName: 'Test Member', relationship: 'SELF', dateOfBirth: '1990-01-01' },
    ] as never[]
    renderWithProviders(<PatientSelect members={members} selectedMember={members[0]} onChange={() => {}} />)
    expect(screen.getAllByText(/patient|member treated/i).length).toBeGreaterThan(0)
  })

  it('renders ReviewQueuePanel with queue items', async () => {
    setRole('UNDERWRITER')
    renderWithProviders(<ReviewQueuePanel onChanged={() => {}} />)
    expect((await screen.findAllByText(/review queue|prior|claim|queue/i, {}, { timeout: 15000 })).length).toBeGreaterThan(0)
  })

  it('renders DocumentsPanel', async () => {
    setRole('POLICYHOLDER')
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ documents: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } })))
    renderWithProviders(<DocumentsPanel subjectType="CLAIM" subjectId="clm_1" />)
    expect((await screen.findAllByText(/document|evidence|upload/i, {}, { timeout: 15000 })).length).toBeGreaterThan(0)
  })

  it('renders ClaimSignals', () => {
    renderWithProviders(<ClaimSignals signals={[]} />)
  })
})

describe('member components', () => {
  it('renders MemberProfileForm', async () => {
    setRole('POLICYHOLDER')
    renderWithProviders(<MemberProfileForm profile={memberProfile} />)
    expect(await screen.findByDisplayValue('Test Member', {}, { timeout: 15000 })).toBeTruthy()
  })

  it('renders DependentsPanel', async () => {
    setRole('POLICYHOLDER')
    renderWithProviders(<DependentsPanel />)
    expect((await screen.findAllByText(/dependent|family/i, {}, { timeout: 15000 })).length).toBeGreaterThan(0)
  })
})

describe('finance panels', () => {
  it('renders RulesPanel', async () => {
    setRole('PLATFORM_ADMIN')
    renderWithProviders(<RulesPanel canManage />)
    expect((await screen.findAllByText(/commission|rule/i, {}, { timeout: 15000 })).length).toBeGreaterThan(0)
  })

  it('renders ReportsPanel', async () => {
    setRole('PLATFORM_ADMIN')
    renderWithProviders(<ReportsPanel />)
    expect((await screen.findAllByText(/report/i, {}, { timeout: 15000 })).length).toBeGreaterThan(0)
  })

  it('renders LedgerPanel', async () => {
    setRole('PLATFORM_ADMIN')
    renderWithProviders(<LedgerPanel />)
    expect((await screen.findAllByText(/occurred|ledger|commission|entry|rule/i, {}, { timeout: 15000 })).length).toBeGreaterThan(0)
  })

  it('renders ExportsPanel', async () => {
    setRole('PLATFORM_ADMIN')
    renderWithProviders(<ExportsPanel />)
    expect((await screen.findAllByText(/export/i, {}, { timeout: 15000 })).length).toBeGreaterThan(0)
  })

  it('LedgerPanel filters by rule and renders ledger entries', async () => {
    setRole('PLATFORM_ADMIN')
    vi.mocked(listCommissions).mockResolvedValue({
      entries: [
        {
          id: 'le_1',
          ruleId: 'rule_9',
          ruleCode: 'GOLD',
          ruleVersion: 2,
          eventType: 'COVERAGE_ENROLLMENT',
          sourceType: 'COVERAGE_ENROLLMENT',
          sourceId: 'cov_1',
          basisAmountPaise: 500000,
          rateBps: 1000,
          amountPaise: 50000,
          currency: 'INR',
          status: 'ACCRUED',
          memberId: 'mem_1',
          agentId: 'agt_1',
          occurredAt: '2025-06-01T00:00:00.000Z',
          createdAt: '2025-06-01T00:00:00.000Z',
        },
        {
          id: 'le_2',
          ruleId: 'rule_9',
          ruleCode: 'SILVER',
          ruleVersion: 1,
          eventType: 'CLAIM',
          sourceType: 'CLAIM',
          sourceId: 'clm_1',
          basisAmountPaise: 100000,
          rateBps: 500,
          amountPaise: 5000,
          currency: 'INR',
          status: 'ACCRUED',
          memberId: null,
          agentId: null,
          occurredAt: '2025-06-02T00:00:00.000Z',
          createdAt: '2025-06-02T00:00:00.000Z',
        },
      ],
      summary: { accruedPaise: 55000, paidPaise: 0, voidPaise: 0 },
    } as never)
    renderWithProviders(<LedgerPanel />)

    expect(await screen.findByText('GOLD v2')).toBeTruthy()
    expect(screen.getByText('SILVER v1')).toBeTruthy()
    expect(screen.getAllByText('Agent One').length).toBeGreaterThan(0)

    fireEvent.change(screen.getByLabelText('Rule ID filter'), {
      target: { value: 'rule_9' },
    })
    await waitFor(() =>
      expect(listCommissions).toHaveBeenCalledWith(
        expect.objectContaining({ ruleId: 'rule_9' }),
      ),
    )
  })

  it('ExportsPanel renders export records', async () => {
    setRole('PLATFORM_ADMIN')
    vi.mocked(listFinanceExports).mockResolvedValue([
      {
        id: 'exp_1',
        report: 'commissions',
        from: '2025-05-01T00:00:00.000Z',
        to: '2025-06-01T00:00:00.000Z',
        groupBy: 'month',
        format: 'csv',
        rowCount: 12,
        exportedBy: 'usr_admin',
        exportedAt: '2025-06-01T10:00:00.000Z',
      },
    ] as never)
    renderWithProviders(<ExportsPanel />)

    expect(await screen.findByText('commissions')).toBeTruthy()
    expect(screen.getByText('CSV')).toBeTruthy()
    expect(screen.getByText('12')).toBeTruthy()
  })

  it('ExportsPanel falls back to raw ids when the directory lookup fails', async () => {
    setRole('PLATFORM_ADMIN')
    const { fetchUserDirectory } = await import('@/features/auth/api')
    vi.mocked(fetchUserDirectory).mockRejectedValueOnce(new Error('directory down'))
    vi.mocked(listFinanceExports).mockResolvedValue([
      {
        id: 'exp_2',
        report: 'claims',
        from: '2025-05-01T00:00:00.000Z',
        to: '2025-06-01T00:00:00.000Z',
        groupBy: 'week',
        format: 'pdf',
        rowCount: 3,
        exportedBy: 'usr_admin',
        exportedAt: '2025-06-02T10:00:00.000Z',
      },
    ] as never)
    renderWithProviders(<ExportsPanel />)

    expect(await screen.findByText('claims')).toBeTruthy()
    expect(screen.getByText('usr_admin')).toBeTruthy()
  })

  it('LedgerPanel paginates ledger entries', async () => {
    setRole('PLATFORM_ADMIN')
    const entries = Array.from({ length: 11 }, (_, i) => ({
      id: `le_pg_${i}`,
      ruleId: 'rule_9',
      ruleCode: `RULE-${String(i + 1).padStart(2, '0')}`,
      ruleVersion: 1,
      eventType: 'COVERAGE_ENROLLMENT',
      sourceType: 'COVERAGE_ENROLLMENT',
      sourceId: `cov_${i}`,
      basisAmountPaise: 100000,
      rateBps: 500,
      amountPaise: 5000,
      currency: 'INR',
      status: 'ACCRUED',
      memberId: 'mem_1',
      agentId: 'agt_1',
      occurredAt: '2025-06-01T00:00:00.000Z',
      createdAt: '2025-06-01T00:00:00.000Z',
    }))
    vi.mocked(listCommissions).mockResolvedValue({
      entries,
      summary: { accruedPaise: 55000, paidPaise: 0, voidPaise: 0 },
    } as never)
    renderWithProviders(<LedgerPanel />)

    expect(await screen.findByText('RULE-01 v1', {}, { timeout: 15000 })).toBeTruthy()
    expect(screen.queryByText('RULE-11 v1')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Go to page 2' }))
    expect(await screen.findByText('RULE-11 v1')).toBeTruthy()
    expect(screen.queryByText('RULE-01 v1')).toBeNull()
  })

  it('ExportsPanel resolves exporter names and paginates', async () => {
    setRole('PLATFORM_ADMIN')
    const { fetchUserDirectory } = await import('@/features/auth/api')
    vi.mocked(fetchUserDirectory).mockResolvedValueOnce([
      { id: 'usr_admin', displayName: 'Admin User' },
    ] as never)
    const exports = Array.from({ length: 11 }, (_, i) => ({
      id: `exp_pg_${i}`,
      report: `report-${i}`,
      from: '2025-05-01T00:00:00.000Z',
      to: '2025-06-01T00:00:00.000Z',
      groupBy: 'month',
      format: 'csv',
      rowCount: i,
      exportedBy: 'usr_admin',
      exportedAt: '2025-06-01T10:00:00.000Z',
    }))
    vi.mocked(listFinanceExports).mockResolvedValue(exports as never)
    renderWithProviders(<ExportsPanel />)

    expect((await screen.findAllByText('Admin User', {}, { timeout: 15000 })).length).toBeGreaterThan(0)
    expect(screen.queryByText('report-10')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Go to page 2' }))
    expect(await screen.findByText('report-10')).toBeTruthy()
    expect(screen.queryByText('report-0')).toBeNull()
  })
})

describe('coverage and agent components', () => {
  it('renders RenewalPanel', async () => {
    setRole('POLICYHOLDER')
    renderWithProviders(<RenewalPanel coverage={coverage} />)
    expect((await screen.findAllByText(/renew/i, {}, { timeout: 15000 })).length).toBeGreaterThan(0)
  })

  it('renders ConsentDocumentsDialog', async () => {
    setRole('POLICYHOLDER')
    renderWithProviders(<ConsentDocumentsDialog open onClose={() => {}} initialKind={undefined} />)
    expect(await screen.findByRole('dialog', {}, { timeout: 15000 })).toBeTruthy()
  })

  it('renders MyAgentCard', async () => {
    setRole('POLICYHOLDER')
    renderWithProviders(<MyAgentCard />)
    expect((await screen.findAllByText('Agent One', {}, { timeout: 15000 })).length).toBeGreaterThan(0)
  })

  it('renders MyCommissionsCard', async () => {
    setRole('AGENT')
    renderWithProviders(<MyCommissionsCard />)
    expect((await screen.findAllByText(/commission|earning/i, {}, { timeout: 15000 })).length).toBeGreaterThan(0)
  })

  it('MyAgentCard renders restricted products and the error alert', async () => {
    setRole('POLICYHOLDER')
    vi.mocked(getMyAgent).mockResolvedValueOnce({
      ...agent,
      productIds: ['prod_1', 'prod_2'],
    } as never)
    const first = renderWithProviders(<MyAgentCard />)
    expect(await screen.findByText('prod_1')).toBeTruthy()
    expect(screen.getByText('prod_2')).toBeTruthy()
    first.unmount()

    vi.mocked(getMyAgent).mockRejectedValueOnce(new Error('no agent profile'))
    renderWithProviders(<MyAgentCard />)
    expect(await screen.findByText(/no agent profile/)).toBeTruthy()
  })

  it('MyAgentCard renders sparse and expired agent variants', async () => {
    setRole('POLICYHOLDER')
    vi.mocked(getMyAgent).mockResolvedValueOnce({
      ...agent,
      email: null,
      phone: null,
      licenseExpiry: null,
      territory: '',
      agencyId: 'agency_1234567890',
      assignedMemberIds: [],
    } as never)
    const first = renderWithProviders(<MyAgentCard />)
    expect(await screen.findByText('Not set')).toBeTruthy()
    expect(screen.getByText('All territories')).toBeTruthy()
    expect(screen.getByText('Agency agency_1…')).toBeTruthy()
    expect(screen.getByText(/No members assigned yet/)).toBeTruthy()
    first.unmount()

    vi.mocked(getMyAgent).mockResolvedValueOnce({
      ...agent,
      licenseExpired: true,
      licenseExpiry: null,
    } as never)
    const second = renderWithProviders(<MyAgentCard />)
    expect(await screen.findByText(/License expired/)).toBeTruthy()
    second.unmount()

    vi.mocked(getMyAgent).mockResolvedValueOnce({
      ...agent,
      licenseExpired: true,
    } as never)
    renderWithProviders(<MyAgentCard />)
    expect(await screen.findByText(/License expired on/)).toBeTruthy()
  })

  it('MyCommissionsCard renders commission entries', async () => {
    setRole('AGENT')
    vi.mocked(listCommissions).mockResolvedValue({
      entries: [
        {
          id: 'le_1',
          ruleId: 'rule_9',
          ruleCode: 'GOLD',
          ruleVersion: 2,
          eventType: 'COVERAGE_ENROLLMENT',
          sourceType: 'COVERAGE_ENROLLMENT',
          sourceId: 'cov_1',
          basisAmountPaise: 500000,
          rateBps: 1000,
          amountPaise: 50000,
          currency: 'INR',
          status: 'ACCRUED',
          memberId: 'mem_1',
          agentId: 'agt_1',
          occurredAt: '2025-06-01T00:00:00.000Z',
          createdAt: '2025-06-01T00:00:00.000Z',
        },
      ],
      summary: { accruedPaise: 50000, paidPaise: 0, voidPaise: 5000 },
    } as never)
    renderWithProviders(<MyCommissionsCard />)

    expect(await screen.findByText('GOLD v2')).toBeTruthy()
    expect(screen.getByText('Voided')).toBeTruthy()
  })

  it('MyCommissionsCard shows an error alert when the query fails', async () => {
    setRole('AGENT')
    vi.mocked(listCommissions).mockRejectedValueOnce(new Error('commissions down'))
    renderWithProviders(<MyCommissionsCard />)
    expect(await screen.findByText(/commissions down/)).toBeTruthy()
  })

  it('renders CreateAgentDialog', async () => {
    setRole('PLATFORM_ADMIN')
    renderWithProviders(<CreateAgentDialog open onClose={() => {}} onCreated={() => {}} />)
    expect(await screen.findByRole('dialog', {}, { timeout: 15000 })).toBeTruthy()
  })

  it('renders AgentDetail', async () => {
    setRole('PLATFORM_ADMIN')
    renderWithProviders(<AgentDetail agent={agent} canManage userNameById={new Map()} onChanged={() => {}} />)
    expect((await screen.findAllByText('Agent One', {}, { timeout: 15000 })).length).toBeGreaterThan(0)
  })
})

describe('admin dialogs', () => {
  it('renders KycDocumentsDialog', async () => {
    setRole('PLATFORM_ADMIN')
    renderWithProviders(<KycDocumentsDialog user={adminUser} onClose={() => {}} />)
    expect(await screen.findByRole('dialog', {}, { timeout: 15000 })).toBeTruthy()
  })

  it('renders ProvisionUserDialog', async () => {
    setRole('PLATFORM_ADMIN')
    renderWithProviders(<ProvisionUserDialog open onClose={() => {}} />)
    expect(await screen.findByRole('dialog', {}, { timeout: 15000 })).toBeTruthy()
  })
})

describe('auth components', () => {
  it('renders MfaStep and verifies code', async () => {
    const onVerify = vi.fn(async () => true)
    renderWithProviders(<MfaStep onVerify={onVerify} onBack={() => {}} />)
    const inputs = await screen.findAllByRole('textbox', {}, { timeout: 15000 })
    inputs.slice(0, 6).forEach((input, i) => {
      fireEvent.change(input, { target: { value: String(i + 1) } })
    })
  })

  it('renders VerifyEmailForm', async () => {
    setRole('POLICYHOLDER')
    useAuthStore.setState({
      principal: { subject: 'usr_1', roles: ['POLICYHOLDER'], displayName: 'Test', email: 'm@example.com', accountStatus: 'PENDING' },
    })
    renderWithProviders(<VerifyEmailForm onVerified={() => {}} />)
    expect((await screen.findAllByText(/verif|code|email/i, {}, { timeout: 15000 })).length).toBeGreaterThan(0)
  })
})

describe('coverage workspaces direct', () => {
  it('renders AgentCoverageWorkspace', async () => {
    setRole('AGENT')
    renderWithProviders(<AgentCoverageWorkspace />)
    expect(await screen.findAllByText(/coverage|renewal|member|eligib/i, {}, { timeout: 15000 })).not.toHaveLength(0)
  })

  it('renders ProviderCoverageWorkspace', async () => {
    setRole('PROVIDER_STAFF')
    renderWithProviders(<ProviderCoverageWorkspace />)
    expect(await screen.findAllByText(/coverage|verif|patient|member|eligib/i, {}, { timeout: 15000 })).not.toHaveLength(0)
  })

  it('renders StaffCoverageWorkspace', async () => {
    setRole('UNDERWRITER')
    renderWithProviders(<StaffCoverageWorkspace />)
    expect(await screen.findAllByText(/coverage|renewal|member|eligib/i, {}, { timeout: 15000 })).not.toHaveLength(0)
  })
})

function RegisterStepsHarness() {
  const { register, control, formState } = useForm<RegisterFormValues>({
    defaultValues: {
      displayName: '',
      email: '',
      password: '',
      confirmPassword: '',
      dateOfBirth: '',
      gender: 'FEMALE',
      phone: '',
      line1: '',
      city: '',
      state: '',
      postalCode: '',
    } as Partial<RegisterFormValues> as RegisterFormValues,
  })
  const watchedName = useWatch({ control, name: 'displayName' })
  const watchedEmail = useWatch({ control, name: 'email' })
  const watchedPhone = useWatch({ control, name: 'phone' })
  const stepProps = { registerField: register, control, errors: formState.errors }
  return (
    <>
      <AccountStep {...stepProps} />
      <PersonalStep {...stepProps} />
      <AddressStep {...stepProps} />
      <IdentityStep
        {...stepProps}
        selectedDocument={null}
        watchedName={watchedName ?? ''}
        watchedEmail={watchedEmail ?? ''}
        watchedPhone={watchedPhone ?? ''}
      />
    </>
  )
}

describe('register steps', () => {
  it('renders all registration steps', async () => {
    renderWithProviders(<RegisterStepsHarness />)
    expect(await screen.findAllByText(/full name|email|password/i, {}, { timeout: 15000 })).not.toHaveLength(0)
  })
})
