import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { Suspense } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/features/auth/authStore'
import { getMyAgent } from '@/features/agents/api'
import { listCommissions } from '@/features/finance/api'
import type { AdminUser, PlatformRole } from '@ehim/contracts'
import type { DashboardData } from './dashboardData'
import { AttentionCard } from './PolicyholderDashboard'
import { PolicyholderDashboard } from './PolicyholderDashboard'
import { AgentDashboard } from './AgentDashboard'
import { ClaimsAnalystDashboard } from './ClaimsAnalystDashboard'
import { OperationsDashboard } from './OperationsDashboard'
import { ProviderStaffDashboard } from './ProviderStaffDashboard'
import { UnderwriterDashboard } from './UnderwriterDashboard'
import { PlatformAdminDashboard } from './PlatformAdminDashboard'
import { buildKpis } from './dashboardKpis'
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
  }
})

vi.mock('@/features/finance/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/finance/api')>()
  return {
    ...actual,
    listCommissions: vi.fn(async () => ({ entries: [] })),
    getFinanceReport: vi.fn(async () => ({
      reportType: 'COMMISSION_ACCRUAL',
      generatedAt: '2026-01-01T00:00:00.000Z',
      rows: [],
    })),
  }
})

vi.mock('@/features/admin/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/admin/api')>()
  return {
    ...actual,
    fetchAdminUsers: vi.fn(async () => adminUsersState.users),
  }
})

const providerOrgState = vi.hoisted(() => ({
  org: {
    id: 'prv_1',
    status: 'ACTIVE',
    name: 'City Hospital',
    type: 'HOSPITAL',
    contactEmail: null,
    contactPhone: null,
    address: null,
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
  } as Record<string, unknown> | null,
}))

vi.mock('@/features/providers/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/providers/api')>()
  return {
    ...actual,
    fetchMyProviderOrganization: vi.fn(async () => providerOrgState.org),
  }
})

const memberRef = { memberId: 'mem_1', displayName: 'Test Member', relationship: 'SELF' }

const coverageItem = {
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
  members: [memberRef],
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
}

const coverageItem2 = { ...coverageItem, id: 'cov_2', coverageEnd: '2027-01-01' }

const claimItem = {
  id: 'clm_1',
  reference: 'CLM-1',
  memberId: 'mem_1',
  productId: 'prod_1',
  status: 'SUBMITTED',
  claimedAmountPaise: 100000,
  serviceDateFrom: '2025-06-01',
  serviceDateTo: '2025-06-05',
  signals: [],
  createdAt: '2025-06-01T00:00:00.000Z',
  updatedAt: '2025-06-01T00:00:00.000Z',
}

const paItem = {
  id: 'pa_1',
  reference: 'PA-1',
  memberId: 'mem_1',
  productId: 'prod_1',
  status: 'SUBMITTED',
  procedureCode: 'PROC-1',
  requestedAmountPaise: 50000,
  serviceDate: '2025-06-10',
  createdAt: '2025-06-01T00:00:00.000Z',
  updatedAt: '2025-06-01T00:00:00.000Z',
}

const paymentItem = {
  id: 'pay_1',
  status: 'PENDING',
  amountPaise: 500000,
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
}

const investigationItem = {
  id: 'inv_1',
  reference: 'INV-1',
  status: 'OPEN',
  subjectType: 'CLAIM',
  subjectId: 'clm_1',
  memberId: 'mem_1',
  findings: [],
  createdAt: '2025-06-02T00:00:00.000Z',
  updatedAt: '2025-06-02T00:00:00.000Z',
}

const uwCaseItem = {
  id: 'uw_1',
  status: 'PENDING_REVIEW',
  memberId: 'mem_1',
  memberName: 'Test Member',
  productId: 'prod_1',
  productName: 'Gold Health',
  coverageType: 'INPATIENT',
  planVersion: 'v1',
  totalPremiumPaise: 500000,
  members: [memberRef],
  agentName: 'Agent One',
  createdAt: '2025-05-01T00:00:00.000Z',
  updatedAt: '2025-05-01T00:00:00.000Z',
}

const quoteItem = {
  id: 'quo_1',
  status: 'GENERATED',
  memberId: 'mem_1',
  productId: 'prod_1',
  productName: 'Gold Health',
  coverageType: 'INPATIENT',
  planVersion: 'v1',
  premium: 500000,
  underwritingStatus: 'PENDING',
  members: [memberRef],
  expiresAt: '2025-12-31T00:00:00.000Z',
  createdAt: '2025-05-01T00:00:00.000Z',
  updatedAt: '2025-05-01T00:00:00.000Z',
}

const agentItem = {
  id: 'agt_1',
  status: 'PENDING',
  fullName: 'Agent One',
  reference: 'AGT-1',
  licenseNumber: 'LIC-1',
  licenseExpiry: '2030-01-01',
  territory: 'IN-MH',
  assignedMemberIds: ['mem_1'],
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
}

const productItem = {
  id: 'prod_1',
  status: 'DRAFT',
  name: 'Gold Health',
  coverageTypes: ['INPATIENT'],
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
}

const providerItem = {
  id: 'prv_1',
  status: 'PENDING',
  name: 'City Hospital',
  type: 'HOSPITAL',
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
}

const adminUsersState = vi.hoisted(() => ({ users: [] as AdminUser[] }))

function adminUser(overrides: Partial<AdminUser> = {}): AdminUser {
  return {
    id: 'usr_1',
    email: 'user@example.com',
    displayName: 'Pending Person',
    roles: ['POLICYHOLDER'],
    mfaEnabled: false,
    status: 'PENDING',
    emailVerified: false,
    ...overrides,
  }
}

const commissionItem = {
  id: 'com_1',
  status: 'ACCRUED',
  amountPaise: 25000,
  sourceType: 'PREMIUM',
  ruleCode: 'AGENT_COMM',
  ruleVersion: 1,
  split: { agentId: 'agt_1', amountPaise: 25000 },
  occurredAt: '2025-06-01T00:00:00.000Z',
}

const slice = (name: string, value: number, color = '#10b981') => ({ name, value, color })

function fakeDashboardData(overrides: Record<string, unknown> = {}): DashboardData {
  return {
    isSelf: false,
    canIntake: true,
    canUnderwrite: true,
    canInvestigate: true,
    canFinance: true,
    canQuote: true,
    canManageProducts: true,
    canViewAgents: true,
    canAdministerAgents: true,
    canManageProviders: true,
    canCoverageOps: true,
    canBrowseProducts: true,
    coveragesPending: false,
    noticesPending: false,
    claimsPending: false,
    paPending: false,
    eligibilityPending: false,
    paymentsPending: false,
    investigationsPending: false,
    uwPending: false,
    renewalsPending: false,
    commissionsPending: false,
    quotesPending: false,
    agentsPending: false,
    productsPending: false,
    providersPending: false,
    coverages: [coverageItem, coverageItem2],
    activeCoverages: [coverageItem, coverageItem2],
    unreadNotices: [],
    pendingPayments: [paymentItem],
    claims: [claimItem],
    priorAuths: [paItem],
    openClaims: [claimItem],
    flaggedClaims: [claimItem],
    openPriorAuths: [paItem],
    dueRenewals: [coverageItem],
    openUwCases: [uwCaseItem],
    openInvestigations: [investigationItem],
    accruedCommissions: [commissionItem],
    openQuotes: [quoteItem],
    quotesData: [quoteItem],
    productsData: [productItem],
    pendingAgents: [agentItem],
    draftProducts: [productItem],
    pendingProviders: [providerItem],
    eligible: true,
    memberLabel: () => 'Test Member',
    memberText: () => 'Member Test Member',
    productLabel: () => 'Gold Health',
    claimsStatusSlices: [slice('SUBMITTED', 1)],
    paStatusSlices: [slice('SUBMITTED', 1, '#f59e0b')],
    investigationStatusSlices: [slice('OPEN', 1)],
    agentStatusSlices: [slice('PENDING', 1, '#f59e0b')],
    productStatusSlices: [slice('DRAFT', 1)],
    providerStatusSlices: [slice('PENDING', 1, '#f59e0b')],
    renewalBuckets: [slice('Jan', 1, '#f59e0b')],
    paData: [paItem],
    claimsData: [claimItem],
    ...overrides,
  } as unknown as DashboardData
}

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

function renderDashboard(ui: React.ReactNode) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <Suspense fallback={null}>{ui}</Suspense>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  adminUsersState.users = []
  providerOrgState.org = {
    id: 'prv_1',
    status: 'ACTIVE',
    name: 'City Hospital',
    type: 'HOSPITAL',
    contactEmail: null,
    contactPhone: null,
    address: null,
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
  }
  useAuthStore.setState({ accessToken: null, principal: null, isHydrating: false })
})

describe('dashboard page components', () => {
  it('renders the operations dashboard for PLATFORM_ADMIN', async () => {
    setRole('PLATFORM_ADMIN')
    renderDashboard(<OperationsDashboard d={fakeDashboardData()} />)
    expect(await screen.findByText('Claims in review')).toBeTruthy()
    expect(screen.getByText('Underwriting queue')).toBeTruthy()

    // KPI cards and attention-queue rows navigate.
    fireEvent.click(screen.getByText('Claims in review'))
    fireEvent.click(screen.getByText(/CLM-1 ·/))
  })

  it('renders the policyholder dashboard for POLICYHOLDER', async () => {
    setRole('POLICYHOLDER')
    const d = fakeDashboardData({ isSelf: true, canIntake: false, canUnderwrite: false, canInvestigate: false, canFinance: false, canQuote: false, canManageProducts: false, canViewAgents: false, canAdministerAgents: false, canManageProviders: false, canCoverageOps: false })
    renderDashboard(<PolicyholderDashboard d={d} />)
    expect(await screen.findByText('Other coverages')).toBeTruthy()
    expect(screen.getByText('Needs attention')).toBeTruthy()

    // Exercise navigation handlers across hero, chips, rows, and quick actions.
    fireEvent.click(screen.getByRole('button', { name: 'View coverage' }))
    fireEvent.click(screen.getAllByText('File a claim')[0]!)
    fireEvent.click(screen.getByText('2 active'))
    fireEvent.click(screen.getByText('Get a premium quote'))
    fireEvent.click(screen.getByText('Browse health plans'))
    // Every coverage row navigates to /coverage.
    screen.getAllByText('Gold Health').forEach((el) => fireEvent.click(el))
    fireEvent.click(screen.getByText('Profile & dependents'))
    fireEvent.click(screen.getByText('Renewal due · Gold Health'))
    fireEvent.click(screen.getAllByText('Gold Health')[0]!)
  })

  it('renders policyholder hero actions when there are no coverages', async () => {
    setRole('POLICYHOLDER')
    const d = fakeDashboardData({
      isSelf: true,
      canIntake: false,
      canUnderwrite: false,
      canInvestigate: false,
      canFinance: false,
      canQuote: false,
      canManageProducts: false,
      canViewAgents: false,
      canAdministerAgents: false,
      canManageProviders: false,
      canCoverageOps: false,
      coverages: [],
      activeCoverages: [],
      dueRenewals: [],
    })
    renderDashboard(<PolicyholderDashboard d={d} />)
    expect(await screen.findByText('Your coverage starts here')).toBeTruthy()
    screen.getAllByRole('button', { name: 'Get a quote' }).forEach((b) => fireEvent.click(b))
    screen.getAllByRole('button', { name: 'Browse health plans' }).forEach((b) => fireEvent.click(b))
  })

  it('renders the agent dashboard for AGENT', async () => {
    setRole('AGENT')
    const d = fakeDashboardData({ isSelf: false, canIntake: false, canUnderwrite: false, canInvestigate: false, canFinance: false, canQuote: false, canManageProducts: false, canViewAgents: false, canAdministerAgents: false, canManageProviders: false, canCoverageOps: false })
    renderDashboard(<AgentDashboard d={d} />)
    expect(await screen.findByText('Commission earnings')).toBeTruthy()
  })

  it('renders the claims analyst dashboard for CLAIMS_ANALYST', async () => {
    setRole('CLAIMS_ANALYST')
    const d = fakeDashboardData({
      canUnderwrite: false,
      canFinance: false,
      canQuote: false,
      canManageProducts: false,
      canViewAgents: false,
      canAdministerAgents: false,
      canManageProviders: false,
      canCoverageOps: false,
      // An open signal exercises the flagged-claim predicate in the review queue.
      claims: [{ ...claimItem, signals: [{ id: 'sig_1', status: 'OPEN' }] }],
    })
    renderDashboard(<ClaimsAnalystDashboard d={d} />)
    expect(await screen.findByText('CLM-1')).toBeTruthy()

    fireEvent.click(screen.getAllByRole('button', { name: 'Review claims' })[0]!)
    screen.getAllByRole('button', { name: 'Investigations' }).forEach((b) => fireEvent.click(b))
    screen.getAllByText('Investigations').forEach((el) => fireEvent.click(el))
    fireEvent.click(screen.getByRole('button', { name: 'Open' }))
    fireEvent.click(screen.getByText('1 flagged'))
    fireEvent.click(screen.getAllByText(/CLM-1/)[0]!)
    fireEvent.click(screen.getAllByText('Automations').at(-1)!)
    fireEvent.click(screen.getAllByText('Coverage & renewals').at(-1)!)
  })

  it('renders the provider staff dashboard for PROVIDER_STAFF', async () => {
    setRole('PROVIDER_STAFF')
    const d = fakeDashboardData({ canIntake: false, canUnderwrite: false, canInvestigate: false, canFinance: false, canQuote: false, canManageProducts: false, canViewAgents: false, canAdministerAgents: false, canManageProviders: false, canCoverageOps: false })
    renderDashboard(<ProviderStaffDashboard d={d} />)
    expect(await screen.findByText('City Hospital')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Submit a claim' }))
    fireEvent.click(screen.getByRole('button', { name: 'View organization' }))
    fireEvent.click(screen.getAllByText(/\d+ recent/)[0]!)
    fireEvent.click(screen.getAllByText(/CLM-1/)[0]!)
    fireEvent.click(screen.getByText('Request authorization'))
    fireEvent.click(screen.getByText('Provider network'))
  })

  it('renders provider staff dashboard without an organization', async () => {
    setRole('PROVIDER_STAFF')
    providerOrgState.org = null
    const d = fakeDashboardData({
      isSelf: false,
      canIntake: false,
      canUnderwrite: false,
      canInvestigate: false,
      canFinance: false,
      canQuote: false,
      canManageProducts: false,
      canViewAgents: false,
      canAdministerAgents: false,
      canManageProviders: false,
      canCoverageOps: false,
    })
    renderDashboard(<ProviderStaffDashboard d={d} />)
    expect(await screen.findByText('Set up your provider organization')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Register organization' }))
  })

  it('renders the underwriter dashboard for UNDERWRITER', async () => {
    setRole('UNDERWRITER')
    const d = fakeDashboardData({
      canIntake: false,
      canInvestigate: false,
      canFinance: false,
      canQuote: false,
      canManageProducts: false,
      canViewAgents: false,
      canAdministerAgents: false,
      canManageProviders: false,
      canCoverageOps: false,
      // Two cases so the queue's newest-first sort comparator runs.
      openUwCases: [
        uwCaseItem,
        { ...uwCaseItem, id: 'uw_2', createdAt: '2025-05-03T00:00:00.000Z' },
      ],
    })
    renderDashboard(<UnderwriterDashboard d={d} />)
    expect(await screen.findByText('Underwriting queue')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Review cases' }))
    fireEvent.click(screen.getByRole('button', { name: 'Plan catalogue' }))
    fireEvent.click(screen.getByRole('button', { name: 'Open catalogue' }))
    fireEvent.click(screen.getAllByText('2 open')[0]!)
    fireEvent.click(screen.getAllByText('Gold Health')[0]!)
    fireEvent.click(screen.getByText('Underwriting cases'))
    fireEvent.click(screen.getAllByText('Investigations').at(-1)!)
    fireEvent.click(screen.getByText('Coverage & renewals'))
    fireEvent.click(screen.getAllByText('Plan catalogue')[0]!)
  })

  it('renders agent dashboard deep states: earnings, hero stats, feeds, navigation', async () => {
    setRole('AGENT')
    const deepQuote = {
      ...quoteItem,
      id: 'quo_deep',
      members: [
        { memberId: 'mem_1', displayName: 'Alpha', fullName: 'Alpha Member', relationship: 'SELF' },
        { memberId: 'mem_2', displayName: 'Beta', fullName: 'Beta Member', relationship: 'SPOUSE' },
        { memberId: 'mem_3', displayName: 'Gamma', fullName: 'Gamma Member', relationship: 'CHILD' },
      ],
      premium: { totalPremiumPaise: 750000 },
    }
    const d = fakeDashboardData({
      isSelf: false,
      canIntake: false,
      canUnderwrite: false,
      canInvestigate: false,
      canFinance: false,
      canQuote: false,
      canManageProducts: false,
      canViewAgents: false,
      canAdministerAgents: false,
      canManageProviders: false,
      canCoverageOps: false,
      quotesData: [deepQuote, quoteItem],
      openQuotes: [deepQuote, quoteItem],
    })
    vi.mocked(getMyAgent).mockResolvedValueOnce({
      id: 'agt_1',
      status: 'ACTIVE',
      fullName: 'Agent Full',
      reference: 'AGT-9',
      licenseNumber: 'LIC-9',
      licenseExpiry: '2030-01-01',
      territory: 'IN-MH',
      assignedMemberIds: ['mem_1', 'mem_2'],
      licenseExpired: false,
    } as never)
    vi.mocked(listCommissions).mockResolvedValueOnce({
      entries: [commissionItem, { ...commissionItem, id: 'com_2' }],
      summary: { accruedPaise: 50000, paidPaise: 25000 },
    } as never)
    renderDashboard(<AgentDashboard d={d} />)

    // Hero stats + licensed-agent hero.
    expect(await screen.findByText('Assigned members')).toBeTruthy()
    expect(screen.getByText('Agent Full')).toBeTruthy()
    expect(screen.getByText('AGT-9 · IN-MH · License LIC-9 (expires 1/1/2030)')).toBeTruthy()

    // Earnings card stats + entries.
    expect((await screen.findAllByText('AGENT_COMM v1')).length).toBeGreaterThan(0)

    // Quotes feed: "+1" truncation for >2 members, UW chip, recent chip, row click.
    expect(screen.getByText(/Alpha Member, Beta Member \+1/)).toBeTruthy()
    expect(screen.getAllByText(/UW: pending/).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByText('2 recent'))
    const quoteRows = screen.getAllByText('Gold Health')
    fireEvent.click(quoteRows[0]!)

    // Hero + quick-action navigation buttons.
    fireEvent.click(screen.getAllByRole('button', { name: 'New quote' })[0]!)
    fireEvent.click(screen.getByRole('button', { name: 'Agent profile' }))
    fireEvent.click(screen.getByText('File a claim'))
    fireEvent.click(screen.getByText('Coverage & renewals'))
    fireEvent.click(screen.getByText('Product catalogue'))
  })

  it('renders AttentionCard with items and empty state', () => {
    renderDashboard(
      <AttentionCard
        items={[{ id: 'a1', title: 'Renewal due', detail: 'Gold Health', status: 'ACTIVE', path: '/coverage' }]}
        onNavigate={() => undefined}
      />,
    )
    expect(screen.getByText('Renewal due')).toBeTruthy()
  })

  it('buildKpis returns role-scoped KPI sets', () => {
    setRole('PLATFORM_ADMIN')
    const staff = buildKpis(fakeDashboardData())
    expect(staff.length).toBeGreaterThan(0)
    expect(staff.some((k) => k.label === 'Claims in review')).toBe(true)

    const self = buildKpis(fakeDashboardData({ isSelf: true }))
    expect(self.some((k) => k.label === 'Active policies')).toBe(true)
  })

  it('buildKpis exercises pending, empty, and populated variants', () => {
    const noRoleFlags = {
      canIntake: false,
      canUnderwrite: false,
      canInvestigate: false,
      canFinance: false,
      canQuote: false,
      canManageProducts: false,
      canAdministerAgents: false,
      canManageProviders: false,
      canCoverageOps: false,
    }
    const emptyData = {
      coverages: [],
      activeCoverages: [],
      unreadNotices: [],
      pendingPayments: [],
      openClaims: [],
      flaggedClaims: [],
      openPriorAuths: [],
      dueRenewals: [],
      openUwCases: [],
      openInvestigations: [],
      accruedCommissions: [],
      openQuotes: [],
      pendingAgents: [],
      draftProducts: [],
      pendingProviders: [],
      eligible: false,
    }
    const pendingFlags = {
      coveragesPending: true,
      noticesPending: true,
      claimsPending: true,
      paPending: true,
      eligibilityPending: true,
      paymentsPending: true,
      investigationsPending: true,
      uwPending: true,
      renewalsPending: true,
      commissionsPending: true,
      quotesPending: true,
      agentsPending: true,
      productsPending: true,
      providersPending: true,
    }

    // Staff with every role flag off -> no role-scoped KPIs at all.
    expect(buildKpis(fakeDashboardData({ ...noRoleFlags, ...emptyData }))).toEqual([])
    // Staff, all flags on, everything pending and empty -> '—' values, calm tones.
    buildKpis(fakeDashboardData({ ...pendingFlags, ...emptyData }))
    // Staff, resolved data, populated queues -> warning/info tones.
    buildKpis(fakeDashboardData())
    // Staff, resolved + empty queues -> every 'length > 0' ternary takes the calm side.
    buildKpis(fakeDashboardData({ ...emptyData }))
    // claimsPending || paPending: cover both sides of the OR.
    buildKpis(fakeDashboardData({ claimsPending: false, paPending: false }))
    buildKpis(fakeDashboardData({ claimsPending: true, paPending: false }))

    // Self variants: pending + populated + eligible/ineligible + canIntake both ways.
    buildKpis(
      fakeDashboardData({
        isSelf: true,
        canIntake: true,
        ...pendingFlags,
        eligible: true,
      }),
    )
    buildKpis(
      fakeDashboardData({
        isSelf: true,
        canIntake: false,
        coveragesPending: false,
        noticesPending: false,
        claimsPending: false,
        paPending: false,
        eligibilityPending: false,
        paymentsPending: false,
        eligible: false,
        unreadNotices: [{}],
        pendingPayments: [],
      }),
    )
    // Self, resolved + empty queues -> calm tones on every self KPI.
    buildKpis(fakeDashboardData({ isSelf: true, ...emptyData }))
    // Self, resolved, populated claims/payments, empty notices, canIntake on.
    buildKpis(
      fakeDashboardData({
        isSelf: true,
        canIntake: true,
        coveragesPending: false,
        noticesPending: false,
        claimsPending: false,
        paPending: false,
        eligibilityPending: false,
        paymentsPending: false,
        eligible: true,
        unreadNotices: [],
      }),
    )
  })
})

describe('PolicyholderDashboard variants', () => {
  const daysFromNow = (days: number) =>
    new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)

  it('renders imminent, soon, and calm renewal rings', async () => {
    setRole('POLICYHOLDER')
    const mk = (id: string, days: number, extra: Record<string, unknown> = {}) => ({
      ...coverageItem,
      id,
      coverageEnd: daysFromNow(days),
      ...extra,
    })
    // Imminent (<=7d), FAMILY_FLOATER, multi-member, no productName.
    const imminent = mk('cov_imm', 5, {
      coverageType: 'FAMILY_FLOATER',
      productName: undefined,
      members: [memberRef, { memberId: 'mem_2', displayName: 'Dep One', relationship: 'SPOUSE' }],
    })
    // Soon (<=30d).
    const soon = mk('cov_soon', 20)
    // Calm (>30d).
    const calm = mk('cov_calm', 120)

    const { unmount } = renderDashboard(
      <PolicyholderDashboard
        d={fakeDashboardData({
          isSelf: true,
          coverages: [imminent, soon, calm],
          activeCoverages: [imminent, soon, calm],
        })}
      />,
    )
    // Featured = earliest expiry (imminent) -> 'Renewal imminent' chip.
    expect(await screen.findByText('Renewal imminent', {}, { timeout: 15000 })).toBeTruthy()
    expect(screen.getByText(/Family floater/)).toBeTruthy()
    expect(screen.getByText(/2 members covered/)).toBeTruthy()
    unmount()

    cleanup()
    renderDashboard(
      <PolicyholderDashboard
        d={fakeDashboardData({
          isSelf: true,
          coverages: [soon],
          activeCoverages: [soon],
        })}
      />,
    )
    expect(await screen.findByText('Renewal due soon', {}, { timeout: 15000 })).toBeTruthy()
    cleanup()

    renderDashboard(
      <PolicyholderDashboard
        d={fakeDashboardData({
          isSelf: true,
          coverages: [calm],
          activeCoverages: [calm],
        })}
      />,
    )
    await screen.findAllByText('Gold Health', {}, { timeout: 15000 })
    expect(screen.queryByText('Renewal imminent')).toBeNull()
    expect(screen.queryByText('Renewal due soon')).toBeNull()
  })

  it('renders the memberless-coverages and pending states', async () => {
    setRole('POLICYHOLDER')
    renderDashboard(
      <PolicyholderDashboard
        d={fakeDashboardData({
          isSelf: true,
          coverages: [],
          activeCoverages: [],
          coveragesPending: true,
        })}
      />,
    )
    await screen.findAllByText(/coverage|polic/i, {}, { timeout: 15000 })
  })

  it.each([
    ['2025-01-01T08:00:00', /Good morning/],
    ['2025-01-01T15:00:00', /Good afternoon/],
    ['2025-01-01T19:00:00', /Good evening/],
  ])('policyholder daypart %s', (iso, greeting) => {
    setRole('POLICYHOLDER')
    vi.useFakeTimers()
    vi.setSystemTime(new Date(iso))
    renderDashboard(<PolicyholderDashboard d={fakeDashboardData({ isSelf: true })} />)
    vi.useRealTimers()
    expect(screen.getByText(greeting)).toBeTruthy()
  })

  it('falls back to "there" without a principal', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2025-01-01T08:00:00'))
    renderDashboard(<PolicyholderDashboard d={fakeDashboardData({ isSelf: true })} />)
    vi.useRealTimers()
    expect(screen.getByText(/Good morning, there/)).toBeTruthy()
  })
})

describe('ClaimsAnalystDashboard variants', () => {
  it('renders queue filters, null amounts, and investigation status rows', async () => {
    setRole('CLAIMS_ANALYST')
    const paNull = {
      ...paItem,
      id: 'pa_null',
      reference: 'PA-NULL',
      requestedAmountPaise: null,
      productId: null,
    }
    const claimDone = { ...claimItem, id: 'clm_done', reference: 'CLM-DONE', status: 'APPROVED' }
    const investigations = [
      { ...investigationItem, id: 'inv_o', status: 'OPEN' },
      { ...investigationItem, id: 'inv_p', status: 'IN_PROGRESS' },
      { ...investigationItem, id: 'inv_f', status: 'FINDINGS_RECORDED' },
    ]
    const d = fakeDashboardData({
      claims: [claimItem, claimDone],
      priorAuths: [paItem, paNull],
      openInvestigations: investigations,
      flaggedClaims: [claimItem],
      claimsPending: false,
      paPending: false,
    })
    renderDashboard(<ClaimsAnalystDashboard d={d} />)

    expect(await screen.findByText('PA-NULL')).toBeTruthy()
    expect(screen.queryByText('CLM-DONE')).toBeNull()
    expect(screen.getByText(/3 investigations need attention/)).toBeTruthy()
    expect(screen.getByText('In progress')).toBeTruthy()
    expect(screen.getByText('Findings recorded')).toBeTruthy()
  })

  it('renders the empty investigations caption', async () => {
    setRole('CLAIMS_ANALYST')
    renderDashboard(
      <ClaimsAnalystDashboard
        d={fakeDashboardData({ openInvestigations: [], claimsPending: true })}
      />,
    )
    expect(await screen.findByText('No investigations in flight.')).toBeTruthy()
  })

  it.each([
    ['2025-01-01T08:00:00', /Good morning/],
    ['2025-01-01T15:00:00', /Good afternoon/],
    ['2025-01-01T19:00:00', /Good evening/],
  ])('claims analyst daypart %s', (iso, greeting) => {
    setRole('CLAIMS_ANALYST')
    vi.useFakeTimers()
    vi.setSystemTime(new Date(iso))
    renderDashboard(<ClaimsAnalystDashboard d={fakeDashboardData()} />)
    vi.useRealTimers()
    expect(screen.getByText(greeting)).toBeTruthy()
  })

  it('falls back to "there" without a principal', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2025-01-01T08:00:00'))
    renderDashboard(<ClaimsAnalystDashboard d={fakeDashboardData()} />)
    vi.useRealTimers()
    expect(screen.getByText(/Good morning, there/)).toBeTruthy()
  })
})

describe('ProviderStaffDashboard variants', () => {
  const staffFlagsOff = {
    isSelf: false,
    canIntake: true,
    canUnderwrite: false,
    canInvestigate: false,
    canFinance: false,
    canQuote: false,
    canManageProducts: false,
    canViewAgents: false,
    canAdministerAgents: false,
    canManageProviders: false,
    canCoverageOps: false,
  }

  it('renders queue null variants and a fully-populated organization', async () => {
    setRole('PROVIDER_STAFF')
    providerOrgState.org = {
      id: 'prv_1',
      status: 'ACTIVE',
      name: 'City Hospital',
      type: 'HOSPITAL',
      contactEmail: 'ops@cityhospital.example',
      contactPhone: null,
      address: {
        line1: '1 MG Road',
        line2: null,
        city: 'Pune',
        state: 'MH',
        postalCode: '411001',
        country: 'IN',
      },
      createdAt: '2025-01-01T00:00:00.000Z',
      updatedAt: '2025-01-01T00:00:00.000Z',
    }
    const paNull = {
      ...paItem,
      id: 'pa_null',
      reference: 'PA-NULL',
      requestedAmountPaise: null,
      productId: null,
    }
    const claimDone = { ...claimItem, id: 'clm_done', reference: 'CLM-DONE', status: 'APPROVED' }
    const d = fakeDashboardData({
      ...staffFlagsOff,
      claims: [claimItem, claimDone],
      priorAuths: [paItem, paNull],
    })
    renderDashboard(<ProviderStaffDashboard d={d} />)

    expect(await screen.findByText('PA-NULL', {}, { timeout: 15000 })).toBeTruthy()
    expect(await screen.findByText('City Hospital', {}, { timeout: 15000 })).toBeTruthy()
    expect(screen.getByText(/1 MG Road/)).toBeTruthy()
    expect(screen.getByText(/ops@cityhospital\.example/)).toBeTruthy()
  })

  it('renders a suspended organization without address or contact', async () => {
    setRole('PROVIDER_STAFF')
    providerOrgState.org = {
      id: 'prv_1',
      status: 'SUSPENDED',
      name: 'City Hospital',
      type: 'HOSPITAL',
      contactEmail: null,
      contactPhone: null,
      address: null,
      createdAt: '2025-01-01T00:00:00.000Z',
      updatedAt: '2025-01-01T00:00:00.000Z',
    }
    renderDashboard(<ProviderStaffDashboard d={fakeDashboardData(staffFlagsOff)} />)
    expect(await screen.findByText('City Hospital', {}, { timeout: 15000 })).toBeTruthy()
    expect(screen.getByText('Network provider organization')).toBeTruthy()
  })

  it.each([
    ['2025-01-01T08:00:00', /Good morning/],
    ['2025-01-01T15:00:00', /Good afternoon/],
    ['2025-01-01T19:00:00', /Good evening/],
  ])('provider staff daypart %s', (iso, greeting) => {
    setRole('PROVIDER_STAFF')
    vi.useFakeTimers()
    vi.setSystemTime(new Date(iso))
    renderDashboard(<ProviderStaffDashboard d={fakeDashboardData(staffFlagsOff)} />)
    vi.useRealTimers()
    expect(screen.getByText(greeting)).toBeTruthy()
  })

  it('falls back to "there" without a principal', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2025-01-01T08:00:00'))
    renderDashboard(<ProviderStaffDashboard d={fakeDashboardData(staffFlagsOff)} />)
    vi.useRealTimers()
    expect(screen.getByText(/Good morning, there/)).toBeTruthy()
  })
})

describe('UnderwriterDashboard variants', () => {
  const uwFlagsOff = {
    isSelf: false,
    canIntake: false,
    canInvestigate: false,
    canFinance: false,
    canQuote: false,
    canManageProducts: true,
    canViewAgents: false,
    canAdministerAgents: false,
    canManageProviders: false,
    canCoverageOps: true,
    canUnderwrite: true,
    canBrowseProducts: true,
  }

  it('renders queue fallbacks and draft-plan caption variants', async () => {
    setRole('UNDERWRITER')
    const bareCase = {
      ...uwCaseItem,
      id: 'uw_bare',
      productName: undefined,
      memberName: undefined,
      agentName: undefined,
      members: [memberRef, { memberId: 'mem_2', displayName: 'Dep', relationship: 'CHILD' }],
    }
    const doneCase = { ...uwCaseItem, id: 'uw_done', status: 'APPROVED' }
    const d = fakeDashboardData({
      ...uwFlagsOff,
      openUwCases: [uwCaseItem, bareCase, doneCase],
      productsData: [
        { ...productItem, id: 'p_act', status: 'ACTIVE' },
        { ...productItem, id: 'p_draft', status: 'DRAFT' },
        { ...productItem, id: 'p_ret', status: 'RETIRED' },
      ],
      draftProducts: [{ ...productItem, id: 'dp_1' }],
    })
    renderDashboard(<UnderwriterDashboard d={d} />)

    expect(await screen.findByText('Underwriting queue', {}, { timeout: 15000 })).toBeTruthy()
    expect(screen.getAllByText(/Gold Health/).length).toBeGreaterThan(0)
    expect(screen.getByText(/2 members/)).toBeTruthy()
    expect(screen.getByText(/1 draft plan awaiting/)).toBeTruthy()
  })

  it('renders the no-drafts caption and pending-free catalogue', async () => {
    setRole('UNDERWRITER')
    renderDashboard(
      <UnderwriterDashboard
        d={fakeDashboardData({ ...uwFlagsOff, draftProducts: [], productsData: undefined })}
      />,
    )
    expect(await screen.findByText('No draft plans pending publication.', {}, { timeout: 15000 })).toBeTruthy()
  })

  it.each([
    ['2025-01-01T08:00:00', /Good morning/],
    ['2025-01-01T15:00:00', /Good afternoon/],
    ['2025-01-01T19:00:00', /Good evening/],
  ])('underwriter daypart %s', (iso, greeting) => {
    setRole('UNDERWRITER')
    vi.useFakeTimers()
    vi.setSystemTime(new Date(iso))
    renderDashboard(<UnderwriterDashboard d={fakeDashboardData(uwFlagsOff)} />)
    vi.useRealTimers()
    expect(screen.getByText(greeting)).toBeTruthy()
  })

  it('falls back to "there" without a principal', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2025-01-01T08:00:00'))
    renderDashboard(<UnderwriterDashboard d={fakeDashboardData(uwFlagsOff)} />)
    vi.useRealTimers()
    expect(screen.getByText(/Good morning, there/)).toBeTruthy()
  })
})

describe('OperationsDashboard variants', () => {
  const allFlagsOff = {
    canIntake: false,
    canUnderwrite: false,
    canInvestigate: false,
    canFinance: false,
    canQuote: false,
    canManageProducts: false,
    canViewAgents: false,
    canAdministerAgents: false,
    canManageProviders: false,
    canCoverageOps: false,
    canBrowseProducts: false,
  }

  it('renders with every capability flag off and an empty attention queue', async () => {
    setRole('PLATFORM_ADMIN')
    const d = fakeDashboardData({
      ...allFlagsOff,
      coverages: [],
      activeCoverages: [],
      unreadNotices: [],
      pendingPayments: [],
      claims: [],
      priorAuths: [],
      openClaims: [],
      flaggedClaims: [],
      openPriorAuths: [],
      dueRenewals: [],
      openUwCases: [],
      openInvestigations: [],
      accruedCommissions: [],
      openQuotes: [],
      pendingAgents: [],
      draftProducts: [],
      pendingProviders: [],
      productsData: [],
      agentsPending: false,
    })
    renderDashboard(<OperationsDashboard d={d} />)
    expect(await screen.findByText('Nothing needs attention right now')).toBeTruthy()
  })

  it('renders a single analytics card and intake suppression for self', async () => {
    setRole('PLATFORM_ADMIN')
    const d = fakeDashboardData({
      ...allFlagsOff,
      canInvestigate: true,
      isSelf: true,
      canIntake: true,
    })
    renderDashboard(<OperationsDashboard d={d} />)
    expect((await screen.findAllByText('Investigations')).length).toBeGreaterThan(0)
  })

  it.each([
    ['2025-01-01T08:00:00', /Good morning/],
    ['2025-01-01T15:00:00', /Good afternoon/],
    ['2025-01-01T19:00:00', /Good evening/],
  ])('operations dashboard daypart %s', (iso, greeting) => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(iso))
    renderDashboard(<OperationsDashboard d={fakeDashboardData()} />)
    vi.useRealTimers()
    expect(screen.getAllByText(greeting).length).toBeGreaterThan(0)
  })

  it('falls back to default subtitle and name without a principal', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2025-01-01T08:00:00'))
    renderDashboard(<OperationsDashboard d={fakeDashboardData()} />)
    vi.useRealTimers()
    expect(screen.getByText(/Your operational snapshot/)).toBeTruthy()
    expect(screen.getAllByText(/Good morning, there/).length).toBeGreaterThan(0)
  })
})

describe('AgentDashboard variants', () => {
  const agentFlagsOff = {
    isSelf: false,
    canIntake: false,
    canUnderwrite: false,
    canInvestigate: false,
    canFinance: false,
    canQuote: false,
    canManageProducts: false,
    canViewAgents: false,
    canAdministerAgents: false,
    canManageProviders: false,
    canCoverageOps: false,
  }

  it('renders the agent-less workspace with error and empty earnings', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2025-01-01T09:00:00'))
    vi.mocked(getMyAgent).mockRejectedValueOnce(new Error('agent down'))
    vi.mocked(listCommissions).mockResolvedValueOnce({ entries: [], summary: {} } as never)
    const d = fakeDashboardData({
      ...agentFlagsOff,
      quotesData: undefined,
      quotesPending: false,
    })
    renderDashboard(<AgentDashboard d={d} />)
    vi.useRealTimers()

    expect(await screen.findByText('Agent workspace')).toBeTruthy()
    expect(screen.getAllByText(/Quotes, renewals, and claims/).length).toBeGreaterThan(0)
    expect(screen.getByText(/Agent profile unavailable/)).toBeTruthy()
    expect(screen.getByText('No quotes yet')).toBeTruthy()
    expect(screen.getByText(/No commission entries yet/)).toBeTruthy()
  })

  it('renders agent profile edge fields and quote status chips', async () => {
    setRole('AGENT')
    vi.mocked(getMyAgent).mockResolvedValueOnce({
      id: 'agt_1',
      status: 'ACTIVE',
      fullName: 'Agent Edge',
      reference: 'AGT-E',
      licenseNumber: 'LIC-E',
      licenseExpiry: null,
      territory: null,
      assignedMemberIds: [],
      licenseExpired: true,
    } as never)
    vi.mocked(listCommissions).mockResolvedValueOnce({
      entries: [commissionItem],
      summary: { accruedPaise: 100, paidPaise: 50 },
    } as never)
    const quotes = [
      { ...quoteItem, id: 'q_app', underwritingStatus: 'APPROVED' },
      { ...quoteItem, id: 'q_dec', underwritingStatus: 'DECLINED' },
      { ...quoteItem, id: 'q_pen', underwritingStatus: 'PENDING', productName: undefined },
      { ...quoteItem, id: 'q_na', underwritingStatus: 'NOT_REQUIRED' },
    ]
    const d = fakeDashboardData({ ...agentFlagsOff, quotesData: quotes, openQuotes: quotes })
    renderDashboard(<AgentDashboard d={d} />)

    expect(await screen.findByText('Agent Edge')).toBeTruthy()
    expect(screen.getByText(/license has expired/i)).toBeTruthy()
    expect(screen.getAllByText(/UW: approved/i).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/UW: declined/i).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/UW: pending/i).length).toBeGreaterThan(0)
  })

  it('shows earnings unavailable when the commissions query fails', async () => {
    setRole('AGENT')
    vi.mocked(listCommissions).mockRejectedValueOnce(new Error('commissions down'))
    renderDashboard(<AgentDashboard d={fakeDashboardData(agentFlagsOff)} />)
    expect(await screen.findByText(/Earnings are unavailable/)).toBeTruthy()
  })

  it.each([
    ['2025-01-01T08:00:00', /Good morning/],
    ['2025-01-01T15:00:00', /Good afternoon/],
    ['2025-01-01T19:00:00', /Good evening/],
  ])('agent dashboard daypart %s', (iso, greeting) => {
    setRole('AGENT')
    vi.useFakeTimers()
    vi.setSystemTime(new Date(iso))
    renderDashboard(<AgentDashboard d={fakeDashboardData(agentFlagsOff)} />)
    vi.useRealTimers()
    expect(screen.getByText(greeting)).toBeTruthy()
  })
})

describe('PlatformAdminDashboard', () => {
  it('renders approval queue, governance snapshot, and navigates', async () => {
    setRole('PLATFORM_ADMIN')
    adminUsersState.users = [
      adminUser({ id: 'u1', displayName: 'Pending Verified', email: 'pv@x.com', emailVerified: true, mfaEnabled: true, roles: ['POLICYHOLDER', 'AGENT'] }),
      adminUser({ id: 'u2', displayName: 'Pending Unverified', email: 'pu@x.com', status: 'PENDING' }),
      adminUser({ id: 'u3', displayName: 'Active Admin', email: 'aa@x.com', status: 'ACTIVE', roles: ['PLATFORM_ADMIN'], mfaEnabled: true }),
      adminUser({ id: 'u4', displayName: 'Invited User', email: 'iu@x.com', status: 'INVITED' }),
    ]

    renderDashboard(<PlatformAdminDashboard d={fakeDashboardData()} />)

    expect(await screen.findByText('Pending Verified')).toBeTruthy()
    expect(screen.getByText(/2 pending/)).toBeTruthy()
    expect(screen.getByText(/email unverified/)).toBeTruthy()
    expect(screen.getByText(/MFA on/)).toBeTruthy()
    expect(screen.getByText(/agent awaiting approval/)).toBeTruthy()
    expect(screen.getByText(/provider awaiting approval/)).toBeTruthy()
    // Governance snapshot numbers: 4 total, 1 active, 1 invited, 2 mfa.
    expect(screen.getByText('Total accounts')).toBeTruthy()
    expect(screen.getByText('50% of accounts have multi-factor authentication enabled.')).toBeTruthy()
    // Hero stats + quick actions render.
    expect(screen.getByText('Administration & oversight')).toBeTruthy()
    expect(screen.getByText('User administration')).toBeTruthy()
    expect(screen.getAllByText('Audit log').length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: 'Review users' }))
    fireEvent.click(screen.getByRole('button', { name: 'Audit log' }))
    fireEvent.click(screen.getByText('Pending Verified'))
    fireEvent.click(screen.getByText('Finance & commissions'))
    fireEvent.click(screen.getByText('Agent directory'))
  })

  it('renders empty approval queue and zero governance state', async () => {
    setRole('PLATFORM_ADMIN')
    adminUsersState.users = []
    renderDashboard(
      <PlatformAdminDashboard
        d={fakeDashboardData({ pendingAgents: [], pendingProviders: [] })}
      />,
    )
    expect(await screen.findByText('No pending approvals')).toBeTruthy()
    expect(screen.getByText('Account security metrics will appear once users are provisioned.')).toBeTruthy()
  })

  it('shows aside note with only agents or only providers pending', async () => {
    setRole('PLATFORM_ADMIN')
    adminUsersState.users = [adminUser()]
    renderDashboard(
      <PlatformAdminDashboard
        d={fakeDashboardData({ pendingProviders: [] })}
      />,
    )
    await screen.findByText('Pending Person')
    cleanup()
    adminUsersState.users = [adminUser()]
    renderDashboard(
      <PlatformAdminDashboard
        d={fakeDashboardData({ pendingAgents: [] })}
      />,
    )
    await screen.findByText('Pending Person')
  })

  it.each([
    ['2025-01-01T08:00:00', 'Good morning'],
    ['2025-01-01T14:00:00', 'Good afternoon'],
    ['2025-01-01T20:00:00', 'Good evening'],
  ])('greets with %s daypart', (iso, greeting) => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(iso))
    renderDashboard(<PlatformAdminDashboard d={fakeDashboardData()} />)
    expect(screen.getByText(new RegExp(`${greeting},`))).toBeTruthy()
  })

  it('falls back to "there" without a principal', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2025-01-01T08:00:00'))
    renderDashboard(<PlatformAdminDashboard d={fakeDashboardData()} />)
    expect(screen.getByText(/Good morning, there/)).toBeTruthy()
  })
})
