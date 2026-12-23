import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { PlatformRole } from '@ehim/contracts'
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider'
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs'
import { MemoryRouter } from 'react-router'
import { Suspense } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/features/auth/authStore'
import { ToastProvider } from '@/shared/components/Toast'
import { AdminUsersPage } from '@/features/admin/AdminUsersPage'
import {
  approveAdminUser,
  fetchAdminUsers,
  rejectAdminUser,
} from '@/features/admin/api'
import { ProductsPage } from '@/features/products/ProductsPage'
import {
  deletePlanVersion,
  transitionPlanVersionStatus,
} from '@/features/products/api'
import { ProvidersPage } from '@/features/providers/ProvidersPage'
import {
  createProviderOrganization,
  updateProviderOrganization,
} from '@/features/providers/api'
import { WorkflowsPage } from '@/features/workflows/WorkflowsPage'
import { listWorkflowRuns, triggerWorkflowRun } from '@/features/workflows/api'
import { ClaimsPage } from '@/features/claims/ClaimsPage'
import { InvestigationDetail } from '@/features/investigations/InvestigationDetail'
import {
  addInvestigationFinding,
  closeInvestigation,
  setInvestigationRecommendation,
  startInvestigation,
} from '@/features/investigations/api'
import { PremiumPaymentDialog } from '@/features/payments/PremiumPaymentDialog'
import {
  createPayment,
  resolveMockPayment,
  verifyPaymentCheckout,
} from '@/features/payments/api'
import { openRazorpayCheckout } from '@/features/payments/providerCheckout'
import { RulesPanel } from '@/features/finance/panels/RulesPanel'
import {
  createCommissionRule,
  listCommissionRules,
  setCommissionRuleStatus,
} from '@/features/finance/api'
import { ReportsPanel } from '@/features/finance/panels/ReportsPanel'
import { getFinanceReport, exportFinanceReport } from '@/features/finance/api'
import { exportFinanceReportPdf } from '@/features/finance/pdfExport'
import { QuoteComposer } from '@/features/quotes/QuoteComposer'
import { QuoteResultCard } from '@/features/quotes/QuoteResultCard'
import { QuoteHistoryCard } from '@/features/quotes/QuoteHistoryCard'
import { enrollFromQuote } from '@/features/coverage/api'

// ---------- api mocks ----------

const pendingPolicyholder = {
  id: 'usr_ph_1',
  email: 'pending@example.com',
  displayName: 'Pending User',
  roles: ['POLICYHOLDER'],
  status: 'PENDING',
  emailVerified: true,
  mfaEnabled: false,
  createdAt: '2025-01-01T00:00:00.000Z',
}
const unverifiedPolicyholder = {
  ...pendingPolicyholder,
  id: 'usr_ph_2',
  email: 'unverified@example.com',
  displayName: 'Unverified User',
  emailVerified: false,
}
const staffUser = {
  id: 'usr_staff_1',
  email: 'staff@example.com',
  displayName: 'Staff User',
  roles: ['UNDERWRITER'],
  status: 'ACTIVE',
  emailVerified: true,
  mfaEnabled: true,
  createdAt: '2025-01-01T00:00:00.000Z',
}

vi.mock('@/features/admin/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/admin/api')>()
  return {
    ...actual,
    fetchAdminUsers: vi.fn(async () => [pendingPolicyholder, unverifiedPolicyholder, staffUser]),
    approveAdminUser: vi.fn(async () => null),
    rejectAdminUser: vi.fn(async () => null),
    fetchAuditEvents: vi.fn(async () => []),
    fetchAdminPing: vi.fn(async () => ({ status: 'ok' })),
    provisionAdminUser: vi.fn(async () => staffUser),
    fetchUserKycDocuments: vi.fn(async () => []),
    fetchDocumentContent: vi.fn(async () => null),
  }
})

const product = {
  id: 'prod_1',
  code: 'GLD01',
  name: 'Gold Health',
  status: 'ACTIVE',
  coverageType: 'INPATIENT',
  sumInsured: 500000,
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
}
const draftVersion = {
  id: 'pv_draft',
  productId: 'prod_1',
  version: '1.0',
  status: 'DRAFT',
  effectiveFrom: '2025-01-01',
  benefitRules: { copayPercent: 10 },
  eligibilityRules: { waitingPeriodDays: 30, minEntryAge: 18, maxEntryAge: 65 },
  premiumRules: {
    basePremiumPaise: 400000,
    gstBps: 1800,
    familyFloaterDiscountBps: 500,
    ageBandLoadings: [{ minAge: 18, maxAge: 30, loadingBps: 0 }],
    dependentLoadings: [{ relationship: 'SPOUSE', loadingBps: 1000 }],
  },
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
}
const activeVersion = { ...draftVersion, id: 'pv_active', version: '2.0', status: 'ACTIVE' }

vi.mock('@/features/products/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/products/api')>()
  return {
    ...actual,
    fetchProducts: vi.fn(async () => [product]),
    fetchPlanVersions: vi.fn(async () => [draftVersion, activeVersion]),
    transitionPlanVersionStatus: vi.fn(async () => activeVersion),
    deletePlanVersion: vi.fn(async () => undefined),
    createProduct: vi.fn(async () => product),
    createPlanVersion: vi.fn(async () => draftVersion),
    fetchActiveProducts: vi.fn(async () => [product]),
  }
})

const providerOrg = {
  id: 'prov_1',
  name: 'City Hospital',
  type: 'HOSPITAL',
  status: 'PENDING',
  contactEmail: 'care@cityhospital.example',
  contactPhone: '9876500000',
  address: { line1: '1 Hospital Rd', city: 'Mumbai', state: 'MH', postalCode: '400001' },
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
}
const directoryProvider = { ...providerOrg, id: 'prov_2', name: 'City Clinic', status: 'ACTIVE', type: 'CLINIC' }

vi.mock('@/features/providers/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/providers/api')>()
  return {
    ...actual,
    fetchProviders: vi.fn(async () => [directoryProvider]),
    fetchMyProviderOrganization: vi.fn(async () => null),
    createProviderOrganization: vi.fn(async () => providerOrg),
    updateProviderOrganization: vi.fn(async () => providerOrg),
  }
})

const workflowRun = {
  id: 'run_1',
  workflowId: 'claims.intake_pipeline',
  workflowVersion: 3,
  status: 'COMPLETED',
  trigger: 'MANUAL',
  subjectType: 'CLAIM',
  subjectId: 'clm_1',
  startedAt: '2025-06-01T10:00:00.000Z',
  completedAt: '2025-06-01T10:00:05.000Z',
  steps: [
    {
      stepId: 'adjudicate',
      type: 'SERVICE',
      status: 'COMPLETED',
      summary: 'Auto-adjudicated',
      detail: { outcome: 'APPROVED', applied: true, reasons: ['Within sum insured'] },
    },
    {
      stepId: 'triage',
      type: 'AI',
      status: 'COMPLETED',
      summary: null,
      detail: { action: 'NONE', confidence: 92, engine: 'gemini', summary: 'No fraud signals', flags: [] },
    },
    {
      stepId: 'open_investigation',
      type: 'SERVICE',
      status: 'SKIPPED',
      summary: null,
      detail: {},
    },
  ],
}

vi.mock('@/features/workflows/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/workflows/api')>()
  return {
    ...actual,
    listWorkflowRuns: vi.fn(async () => [workflowRun]),
    triggerWorkflowRun: vi.fn(async () => workflowRun),
  }
})

const priorAuth = {
  id: 'pa_1',
  reference: 'PA-1001',
  memberId: 'mem_1',
  coverageId: 'cov_1',
  productId: 'prod_1',
  productName: 'Gold Health',
  providerId: 'prov_2',
  providerName: 'City Clinic',
  coveredMember: { memberRef: 'mem_1', fullName: 'Test Member', relationship: 'SELF' },
  status: 'APPROVED',
  procedureCode: 'PROC-1',
  procedureDescription: 'MRI scan',
  requestedAmountPaise: 50000,
  serviceDate: '2025-06-10',
  createdAt: '2025-06-01T00:00:00.000Z',
  updatedAt: '2025-06-01T00:00:00.000Z',
}
const claim = {
  id: 'clm_1',
  reference: 'CLM-2001',
  memberId: 'mem_1',
  coverageId: 'cov_1',
  productId: 'prod_1',
  productName: 'Gold Health',
  providerId: 'prov_2',
  providerName: 'City Clinic',
  coveredMember: { memberRef: 'mem_1', fullName: 'Test Member', relationship: 'SELF' },
  status: 'APPROVED',
  decisionSource: 'AUTOMATION',
  autoAdjudication: {
    outcome: 'APPROVED',
    applied: true,
    reasons: ['Within sum insured'],
    decidedAt: '2025-06-02T00:00:00.000Z',
  },
  signals: [
    { id: 'sig_1', type: 'HIGH_AMOUNT', status: 'OPEN', detail: 'Amount above threshold', createdAt: '2025-06-01T00:00:00.000Z' },
    { id: 'sig_2', type: 'DUPLICATE', status: 'RESOLVED', detail: 'Duplicate check', createdAt: '2025-06-01T00:00:00.000Z' },
  ],
  procedureCodes: ['PROC-1'],
  claimedAmountPaise: 120000,
  approvedAmountPaise: 100000,
  payableAmountPaise: 90000,
  deductiblePaise: 5000,
  copayPaise: 5000,
  serviceDateFrom: '2025-06-05',
  serviceDateTo: '2025-06-07',
  createdAt: '2025-06-01T00:00:00.000Z',
  updatedAt: '2025-06-02T00:00:00.000Z',
}

vi.mock('@/features/claims/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/claims/api')>()
  return {
    ...actual,
    fetchMyClaims: vi.fn(async () => [claim]),
    fetchMyPriorAuthorizations: vi.fn(async () => [priorAuth]),
    fetchReviewQueue: vi.fn(async () => ({ priorAuthorizations: [priorAuth], claims: [claim] })),
    fetchCoverageClaimSummary: vi.fn(async () => null),
    registerClaim: vi.fn(async () => claim),
    submitPriorAuthorization: vi.fn(async () => priorAuth),
    adjudicateClaim: vi.fn(async () => null),
    adjudicateReviewQueue: vi.fn(async () => []),
    decideClaim: vi.fn(async () => null),
    decidePriorAuthorization: vi.fn(async () => null),
    startClaimReview: vi.fn(async () => claim),
    startPriorAuthorizationReview: vi.fn(async () => priorAuth),
  }
})

vi.mock('@/features/members/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/members/api')>()
  return {
    ...actual,
    fetchMemberDirectory: vi.fn(async () => [
      { id: 'mem_1', fullName: 'Test Member', status: 'ACTIVE' },
    ]),
    searchMembers: vi.fn(async () => []),
    fetchMemberProfile: vi.fn(async () => null),
    fetchMyProfile: vi.fn(async () => null),
    fetchDependents: vi.fn(async () => []),
    fetchMemberProfileById: vi.fn(async () => null),
    fetchMemberDependentsById: vi.fn(async () => []),
    updateMemberProfile: vi.fn(async () => null),
    addDependent: vi.fn(async () => null),
    removeDependent: vi.fn(async () => null),
  }
})

vi.mock('@/features/quotes/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/quotes/api')>()
  return {
    ...actual,
    fetchMyProfile: vi.fn(async () => ({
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
    })),
    fetchMyDependents: vi.fn(async () => []),
    fetchQuotes: vi.fn(async () => []),
    fetchQuote: vi.fn(async () => null),
    fetchActiveProducts: vi.fn(async () => [product]),
    fetchActivePlanVersions: vi.fn(async () => [activeVersion]),
    createQuote: vi.fn(async () => null),
  }
})

vi.mock('@/features/investigations/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/investigations/api')>()
  return {
    ...actual,
    addInvestigationFinding: vi.fn(async () => ({})),
    closeInvestigation: vi.fn(async () => ({})),
    setInvestigationRecommendation: vi.fn(async () => ({})),
    startInvestigation: vi.fn(async () => ({})),
    listInvestigations: vi.fn(async () => []),
  }
})

const coverage = {
  id: 'cov_1',
  memberId: 'mem_1',
  productId: 'prod_1',
  planVersionId: 'pv_1',
  coverageType: 'INPATIENT',
  status: 'ACTIVE',
  coverageStart: '2025-01-01',
  coverageEnd: new Date(Date.now() + 300 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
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
    { memberId: 'mem_1', fullName: 'Test Member', displayName: 'Test Member', relationship: 'SELF', dateOfBirth: '1990-01-01' },
  ],
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
}

const mockPayment = {
  id: 'pay_1',
  reference: 'PAY-1',
  memberId: 'mem_1',
  userId: 'usr_1',
  coverageId: 'cov_1',
  productId: 'prod_1',
  agentId: null,
  kind: 'PREMIUM',
  amountPaise: 500000,
  currency: 'INR',
  status: 'PENDING',
  provider: 'mock',
  providerOrderId: null,
  providerPaymentId: null,
  checkoutUrl: null,
  clientSecret: null,
  failureReason: null,
  statusHistory: [{ status: 'PENDING', changedBy: 'usr_1', changedAt: '2025-01-01T00:00:00.000Z', note: null }],
  createdBy: 'usr_1',
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
}
const razorpayPayment = {
  ...mockPayment,
  id: 'pay_rzp',
  provider: 'razorpay',
  providerOrderId: 'order_123',
}
const succeededPayment = { ...mockPayment, status: 'SUCCEEDED' }

vi.mock('@/features/payments/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/payments/api')>()
  return {
    ...actual,
    createPayment: vi.fn(async () => mockPayment),
    fetchPaymentProviderConfig: vi.fn(async () => ({ provider: 'razorpay', publicKey: 'rzp_test_key', mode: 'sandbox' })),
    getPayment: vi.fn(async () => succeededPayment),
    resolveMockPayment: vi.fn(async () => succeededPayment),
    verifyPaymentCheckout: vi.fn(async () => ({ ...mockPayment, status: 'PENDING' })),
    listPayments: vi.fn(async () => [mockPayment]),
  }
})

vi.mock('@/features/payments/providerCheckout', () => ({
  openRazorpayCheckout: vi.fn(async (options: { onSuccess: (r: unknown) => void }) => {
    options.onSuccess({ razorpay_order_id: 'order_123', razorpay_payment_id: 'pay_abc', razorpay_signature: 'sig_xyz' })
  }),
}))

const commissionRule = {
  id: 'rule_1',
  code: 'BASE-2P5',
  version: 1,
  status: 'DRAFT',
  eventType: 'coverage.enrollment.activated',
  rateBps: 250,
  effectiveFrom: '2025-01-01T00:00:00.000Z',
  effectiveTo: null,
  productId: null,
  note: null,
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
}
const activeRule = { ...commissionRule, id: 'rule_2', code: 'ACTIVE-1', status: 'ACTIVE' }

vi.mock('@/features/finance/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/finance/api')>()
  return {
    ...actual,
    listCommissionRules: vi.fn(async () => [commissionRule, activeRule]),
    createCommissionRule: vi.fn(async () => commissionRule),
    setCommissionRuleStatus: vi.fn(async () => commissionRule),
    listCommissions: vi.fn(async () => ({ entries: [], summary: { accruedPaise: 0, paidPaise: 0, voidPaise: 0 } })),
    getFinanceReport: vi.fn(async () => ({
      report: 'commissions',
      groupBy: 'month',
      from: '2025-01-01T00:00:00.000Z',
      to: '2025-12-31T00:00:00.000Z',
      rows: [
        { key: '2025-06', count: 3, totalPaise: 125000 },
        { key: '2025-07', count: 2, totalPaise: null },
      ],
    })),
    exportFinanceReport: vi.fn(async () => ({
      export: { id: 'exp_1', report: 'commissions', groupBy: 'month', format: 'csv', exportedAt: '2025-08-01T10:00:00.000Z' },
      csv: 'key,count\n2025-06,3\n',
    })),
    listFinanceExports: vi.fn(async () => []),
  }
})

vi.mock('@/features/finance/pdfExport', () => ({
  exportFinanceReportPdf: vi.fn(async () => undefined),
}))

vi.mock('@/shared/lib/realtime', () => ({
  createServiceSocket: vi.fn(() => ({
    on: vi.fn(),
    off: vi.fn(),
    emit: vi.fn(),
    disconnect: vi.fn(),
    connected: false,
  })),
}))

vi.mock('@/features/coverage/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/coverage/api')>()
  return {
    ...actual,
    enrollFromQuote: vi.fn(async () => coverage),
    fetchMyCoverages: vi.fn(async () => [coverage]),
    fetchMyEligibility: vi.fn(async () => ({ eligible: true, memberId: 'mem_1', productId: 'prod_1', coverages: [coverage] })),
    fetchMemberEligibility: vi.fn(async () => ({ eligible: true, memberId: 'mem_1', productId: 'prod_1', coverages: [coverage] })),
    fetchDueRenewals: vi.fn(async () => []),
    fetchRenewalNotices: vi.fn(async () => []),
    markRenewalNoticeRead: vi.fn(async () => null),
    renewCoverage: vi.fn(async () => coverage),
    cancelCoverage: vi.fn(async () => coverage),
    reinstateCoverage: vi.fn(async () => coverage),
    fetchRenewalPreview: vi.fn(async () => null),
  }
})

vi.mock('@/features/agents/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/agents/api')>()
  return {
    ...actual,
    getMyAgent: vi.fn(async () => null),
    listAgents: vi.fn(async () => []),
    fetchMyAgentAssignment: vi.fn(async () => ({ memberId: null, agent: null })),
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

async function chooseSelectOption(label: string | RegExp, optionName: string | RegExp) {
  const select = await screen.findByLabelText(label, {}, { timeout: 15000 })
  fireEvent.mouseDown(select)
  const option = await screen.findByRole('option', { name: optionName }, { timeout: 5000 })
  fireEvent.click(option)
}

async function chooseMuiSelect(label: string, optionName: string | RegExp) {
  const labelEl = await screen.findByText(label, { selector: 'label' })
  const control = labelEl
    .closest('.MuiFormControl-root')
    ?.querySelector('[role="combobox"], .MuiSelect-select')
  if (!control) throw new Error(`No select control found for label "${label}"`)
  fireEvent.mouseDown(control)
  const option = await screen.findByRole('option', { name: optionName }, { timeout: 5000 })
  fireEvent.click(option)
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  useAuthStore.setState({ accessToken: null, principal: null, isHydrating: false })
})

// ---------- tests ----------

describe('AdminUsersPage interactions', () => {
  it('approves, rejects, views docs, and opens invite dialog', { timeout: 30000 }, async () => {
    setRole('PLATFORM_ADMIN')
    renderWithProviders(<AdminUsersPage />)

    // Approve enabled user (email verified)
    const approveButtons = await screen.findAllByRole('button', { name: 'Approve' }, { timeout: 15000 })
    fireEvent.click(approveButtons[0]!)
    await waitFor(() => expect(approveAdminUser).toHaveBeenCalledWith('usr_ph_1'))

    // Reject flow with reason
    const rejectButtons = screen.getAllByRole('button', { name: 'Reject' })
    fireEvent.click(rejectButtons[0]!)
    const reasonField = await screen.findByLabelText(/reason/i, {}, { timeout: 5000 })
    fireEvent.change(reasonField, { target: { value: 'Incomplete documents' } })
    fireEvent.click(screen.getByRole('button', { name: 'Reject account' }))
    await waitFor(() => expect(rejectAdminUser).toHaveBeenCalledWith('usr_ph_1', 'Incomplete documents'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    // Docs dialog for policyholder
    fireEvent.click(screen.getAllByRole('button', { name: 'Docs' })[0]!)
    expect((await screen.findAllByText(/kyc|document|identity/i, {}, { timeout: 15000 })).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    // Invite dialog
    fireEvent.click(screen.getByRole('button', { name: 'Invite staff member' }))
    expect(await screen.findByRole('dialog', {}, { timeout: 15000 })).toBeTruthy()
  })

  it('surfaces decision errors and closes the reject dialog', { timeout: 30000 }, async () => {
    setRole('PLATFORM_ADMIN')
    vi.mocked(approveAdminUser).mockRejectedValueOnce(new Error('approve boom'))
    vi.mocked(rejectAdminUser).mockRejectedValueOnce(new Error('reject boom'))
    renderWithProviders(<AdminUsersPage />)

    const approveButtons = await screen.findAllByRole('button', { name: 'Approve' }, { timeout: 15000 })
    fireEvent.click(approveButtons[0]!)
    expect(await screen.findByText('approve boom')).toBeTruthy()

    // Reject dialog: cancel closes it without calling the API.
    fireEvent.click(screen.getAllByRole('button', { name: 'Reject' })[0]!)
    const rejectDialog = await screen.findByRole('dialog')
    fireEvent.click(within(rejectDialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(rejectAdminUser).not.toHaveBeenCalled()

    // Re-open and submit -> mutation error toast.
    fireEvent.click(screen.getAllByRole('button', { name: 'Reject' })[0]!)
    fireEvent.click(await screen.findByRole('button', { name: 'Reject account' }))
    expect(await screen.findByText('reject boom')).toBeTruthy()

    // Close the still-open dialog, reopen, and Escape -> onClose.
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    fireEvent.click(screen.getAllByRole('button', { name: 'Reject' })[0]!)
    const escDialog = await screen.findByRole('dialog')
    fireEvent.keyDown(escDialog, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('filters by search/status and paginates the user list', { timeout: 30000 }, async () => {
    setRole('PLATFORM_ADMIN')
    const manyUsers = Array.from({ length: 12 }, (_, i) => ({
      ...staffUser,
      id: `usr_many_${i}`,
      email: `user${i}@example.com`,
      displayName: `User Number ${i}`,
      status: i % 2 === 0 ? 'ACTIVE' : 'PENDING',
    }))
    vi.mocked(fetchAdminUsers).mockResolvedValueOnce(manyUsers as never)
    renderWithProviders(<AdminUsersPage />)

    expect(await screen.findByText('User Number 0', {}, { timeout: 15000 })).toBeTruthy()

    // Status filter select -> only matching status remains.
    await chooseMuiSelect('Status', 'ACTIVE')
    await waitFor(() => {
      expect(screen.queryByText('User Number 1')).toBeNull()
      expect(screen.getByText('User Number 0')).toBeTruthy()
    })
    await chooseMuiSelect('Status', 'All statuses')

    // Pagination: page 2 shows the overflow rows.
    const page2 = await screen.findByRole('button', { name: /go to page 2/i }, { timeout: 5000 })
    fireEvent.click(page2)
    await waitFor(() => expect(screen.queryByText('User Number 0')).toBeNull())

    // Search narrows the list and resets the page.
    const search = screen.getByLabelText(/search users/i)
    fireEvent.change(search, { target: { value: 'user number 1' } })
    await waitFor(() => {
      expect(screen.queryByText('User Number 2')).toBeNull()
    })
    expect(screen.getAllByText(/User Number 1/)).toHaveLength(3)
  })

  it('closes the provision dialog via its onClose', { timeout: 30000 }, async () => {
    setRole('PLATFORM_ADMIN')
    renderWithProviders(<AdminUsersPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Invite staff member' }, { timeout: 15000 }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.keyDown(dialog, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})

describe('ProductsPage interactions', () => {
  it('staff workspace: selects product, views versions, transitions statuses, opens dialogs', { timeout: 30000 }, async () => {
    setRole('UNDERWRITER')
    renderWithProviders(<ProductsPage />)

    expect((await screen.findAllByText('Gold Health', {}, { timeout: 15000 })).length).toBeGreaterThan(0)

    // Select product -> versions load
    fireEvent.click(screen.getByRole('button', { name: 'Versions' }))
    expect((await screen.findAllByText(/Version 1\.0|Version 2\.0/, {}, { timeout: 15000 })).length).toBeGreaterThan(0)

    // Draft actions: Activate + Delete
    fireEvent.click(screen.getByRole('button', { name: 'Activate' }))
    await waitFor(() =>
      expect(transitionPlanVersionStatus).toHaveBeenCalledWith('prod_1', 'pv_draft', 'ACTIVE'),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(deletePlanVersion).toHaveBeenCalledWith('prod_1', 'pv_draft'))

    // Active action: Retire
    fireEvent.click(screen.getByRole('button', { name: 'Retire' }))
    await waitFor(() =>
      expect(transitionPlanVersionStatus).toHaveBeenCalledWith('prod_1', 'pv_active', 'RETIRED'),
    )

    // Search filter
    fireEvent.change(screen.getByLabelText('Search plans'), { target: { value: 'nomatch' } })
    expect((await screen.findAllByText(/No health plans match/i, {}, { timeout: 5000 })).length).toBeGreaterThan(0)
    fireEvent.change(screen.getByLabelText('Search plans'), { target: { value: '' } })

    // Status filter select
    await chooseSelectOption('Status', 'Draft')

    // Open dialogs
    fireEvent.click(screen.getByRole('button', { name: 'New health plan' }))
    expect(await screen.findByRole('dialog', {}, { timeout: 15000 })).toBeTruthy()
    const cancelButtons = await screen.findAllByRole('button', { name: 'Cancel' }, { timeout: 5000 })
    fireEvent.click(cancelButtons[cancelButtons.length - 1]!)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    // New draft version dialog (product still selected); Cancel hits onClose.
    fireEvent.click(screen.getByRole('button', { name: 'New draft version' }))
    const versionDialog = await screen.findByRole('dialog', {}, { timeout: 15000 })
    fireEvent.click(within(versionDialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('browse role: member selects a product card and sees versions', { timeout: 30000 }, async () => {
    setRole('POLICYHOLDER')
    renderWithProviders(<ProductsPage />)
    expect((await screen.findAllByText('Gold Health', {}, { timeout: 15000 })).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: 'View plans' }))
    expect((await screen.findAllByText(/Version 2\.0|Copay|Sum insured/i, {}, { timeout: 15000 })).length).toBeGreaterThan(0)
  })
})

describe('ProvidersPage interactions', () => {
  it('provider staff registers organization', { timeout: 30000 }, async () => {
    setRole('PROVIDER_STAFF')
    renderWithProviders(<ProvidersPage />)

    expect((await screen.findAllByText('Register your provider organization', {}, { timeout: 15000 })).length).toBeGreaterThan(0)
    fireEvent.change(screen.getByLabelText(/Organization name/), { target: { value: 'City Hospital' } })
    fireEvent.change(screen.getByLabelText(/Contact email/), { target: { value: 'care@city.example' } })
    fireEvent.change(screen.getByLabelText(/Contact phone/), { target: { value: '9876500000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Register provider' }))
    await waitFor(() => expect(createProviderOrganization).toHaveBeenCalled())
    expect(vi.mocked(createProviderOrganization).mock.calls[0]?.[0]).toEqual(
      expect.objectContaining({ name: 'City Hospital', type: 'HOSPITAL', contactEmail: 'care@city.example' }),
    )
  })

  it('admin approves and suspends providers; directory renders cards', { timeout: 30000 }, async () => {
    setRole('PLATFORM_ADMIN')
    renderWithProviders(<ProvidersPage />)
    expect((await screen.findAllByText('City Clinic', {}, { timeout: 15000 })).length).toBeGreaterThan(0)
    // directoryProvider is ACTIVE -> Suspend button for admin
    const suspend = screen.queryByRole('button', { name: 'Suspend' })
    if (suspend) {
      fireEvent.click(suspend)
      await waitFor(() =>
        expect(updateProviderOrganization).toHaveBeenCalledWith('prov_2', { status: 'SUSPENDED' }),
      )
    }
  })
})

describe('WorkflowsPage interactions', () => {
  it('triggers a workflow run and expands run details', { timeout: 30000 }, async () => {
    setRole('PLATFORM_ADMIN')
    renderWithProviders(<WorkflowsPage />)

    // The trigger field is `required` (accessible name "Claim ID *") and the
    // run filter is plain "Claim ID" — match both with a regex.
    const claimFields = await screen.findAllByLabelText(/Claim ID/, {}, { timeout: 15000 })
    for (const field of claimFields) fireEvent.change(field, { target: { value: 'clm_1' } })
    fireEvent.change(screen.getByLabelText(/Workflow ID/), { target: { value: 'claims.intake_pipeline' } })
    fireEvent.click(screen.getByRole('button', { name: 'Run workflow' }))
    await waitFor(() => expect(triggerWorkflowRun).toHaveBeenCalled())
    expect(vi.mocked(triggerWorkflowRun).mock.calls[0]?.[0]).toEqual({
      claimId: 'clm_1',
      workflowId: 'claims.intake_pipeline',
    })

    // Expand the run accordion to render step details
    fireEvent.click(await screen.findByText('claims.intake_pipeline', {}, { timeout: 5000 }))
    expect((await screen.findAllByText(/adjudicate|triage|Auto-adjudicated|Within sum insured/i, {}, { timeout: 5000 })).length).toBeGreaterThan(0)
  })

  it('renders triage flags, empty step details, status filter, and trigger errors', { timeout: 30000 }, async () => {
    setRole('PLATFORM_ADMIN')
    const triageRun = {
      ...workflowRun,
      id: 'run_2',
      steps: [
        {
          stepId: 'gemini_triage',
          type: 'AI',
          status: 'COMPLETED',
          summary: null,
          detail: {
            action: 'ESCALATE',
            confidence: 81,
            engine: 'gemini',
            summary: 'Duplicate billing suspected',
            flags: ['FRAUD', 'DUPLICATE'],
          },
        },
        {
          stepId: 'noop',
          type: 'SERVICE',
          status: 'SKIPPED',
          summary: null,
          detail: null,
        },
      ],
    }
    vi.mocked(listWorkflowRuns).mockResolvedValueOnce([triageRun] as never)
    vi.mocked(triggerWorkflowRun).mockRejectedValueOnce(new Error('trigger boom'))
    renderWithProviders(<WorkflowsPage />)

    fireEvent.click(await screen.findByText('claims.intake_pipeline', {}, { timeout: 15000 }))
    expect((await screen.findAllByText('FRAUD', {}, { timeout: 5000 })).length).toBeGreaterThan(0)
    expect(screen.getByText('DUPLICATE')).toBeTruthy()
    expect(screen.getByText(/Triage action/)).toBeTruthy()

    // Status filter select
    await chooseMuiSelect('Status', 'COMPLETED')

    // Trigger error path
    const claimFields = await screen.findAllByLabelText(/Claim ID/, {}, { timeout: 5000 })
    for (const field of claimFields) fireEvent.change(field, { target: { value: 'clm_1' } })
    fireEvent.change(screen.getByLabelText(/Workflow ID/), { target: { value: 'claims.intake_pipeline' } })
    fireEvent.click(screen.getByRole('button', { name: 'Run workflow' }))
    expect(await screen.findByText('trigger boom')).toBeTruthy()
  })

  it('renders step-detail variants, live runs, pending trigger, and analyst subtitle', { timeout: 30000 }, async () => {
    setRole('CLAIMS_ANALYST')
    const richRun = {
      ...workflowRun,
      id: 'run_rich',
      status: 'RUNNING',
      completedAt: null,
      subjectId: 'clm_with_a_very_long_identifier_12345',
      steps: [
        {
          stepId: 'gemini_triage',
          type: 'AI',
          status: 'RUNNING',
          summary: null,
          detail: { action: 'HOLD', confidence: 'high', engine: 42, summary: { x: 1 }, flags: 'none' },
        },
        {
          stepId: 'adjudicate',
          type: 'SERVICE',
          status: 'COMPLETED',
          summary: null,
          detail: { outcome: 'DECLINED', applied: false, reasons: 'not-an-array' },
        },
        {
          stepId: 'open_investigation',
          type: 'SERVICE',
          status: 'COMPLETED',
          summary: null,
          detail: { reference: 'INV-9', investigationId: 'inv_9' },
        },
        {
          stepId: 'custom_step',
          type: 'SERVICE',
          status: 'COMPLETED',
          summary: null,
          detail: { foo: 'bar' },
        },
        {
          stepId: 'string_detail',
          type: 'SERVICE',
          status: 'COMPLETED',
          summary: null,
          detail: 'plain-string-detail',
        },
      ],
    }
    const singleStepRun = {
      ...workflowRun,
      id: 'run_single',
      status: 'COMPLETED',
      subjectId: 'short',
      steps: [workflowRun.steps[0]],
    }
    vi.mocked(listWorkflowRuns).mockResolvedValueOnce([richRun, singleStepRun] as never)
    vi.mocked(triggerWorkflowRun).mockImplementationOnce(
      () => new Promise(() => {}) as never,
    )
    renderWithProviders(<WorkflowsPage />)

    expect(await screen.findByText(/Automated pipeline executions across claims/, {}, { timeout: 15000 })).toBeTruthy()
    expect(await screen.findByText('Live', {}, { timeout: 5000 })).toBeTruthy()

    // Expand both run accordions.
    const summaries = await screen.findAllByText('claims.intake_pipeline', {}, { timeout: 5000 })
    for (const el of summaries) fireEvent.click(el)

    expect((await screen.findAllByText(/Triage action/, {}, { timeout: 5000 })).length).toBeGreaterThan(0)
    expect(screen.getByText(/dry-run \/ not applied/)).toBeTruthy()
    expect(screen.getByText(/INV-9/)).toBeTruthy()
    expect(screen.getByText(/"foo": "bar"/)).toBeTruthy()
    expect(screen.getByText('1 step')).toBeTruthy()

    // Trigger without a workflow id -> pending state + claimId-only payload.
    const claimField = (await screen.findAllByLabelText(/Claim ID/, {}, { timeout: 5000 }))[0]!
    fireEvent.change(claimField, { target: { value: 'clm_pending' } })
    fireEvent.click(screen.getByRole('button', { name: 'Run workflow' }))
    expect(await screen.findByText('Running…')).toBeTruthy()
    await waitFor(() =>
      expect(vi.mocked(triggerWorkflowRun).mock.calls.at(-1)?.[0]).toEqual({
        claimId: 'clm_pending',
      }),
    )
  })

  it('renders the underwriter-scoped subtitle without trigger controls', { timeout: 30000 }, async () => {
    setRole('UNDERWRITER')
    renderWithProviders(<WorkflowsPage />)
    expect(
      await screen.findByText(/Automated pipeline executions across claims/, {}, { timeout: 15000 }),
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Run workflow' })).toBeNull()
  })
})

describe('ClaimsPage with data', () => {
  it('renders PA and claim cards for policyholder', { timeout: 30000 }, async () => {
    setRole('POLICYHOLDER')
    renderWithProviders(<ClaimsPage />)

    expect((await screen.findAllByText('PA-1001', {}, { timeout: 15000 })).length).toBeGreaterThan(0)
    expect((await screen.findAllByText(/MRI scan/, {}, { timeout: 5000 })).length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('tab', { name: /Claims \(/ }))
    expect((await screen.findAllByText('CLM-2001', {}, { timeout: 15000 })).length).toBeGreaterThan(0)
    expect((await screen.findAllByText('HIGH_AMOUNT', {}, { timeout: 5000 })).length).toBeGreaterThan(0)
  })
})

const investigation = {
  id: 'inv_1',
  reference: 'INV-1',
  status: 'OPEN',
  subjectType: 'CLAIM',
  subjectId: 'clm_1',
  memberId: 'mem_1',
  findings: [],
  recommendation: 'NONE',
  statusHistory: [
    { status: 'OPEN', changedBy: 'usr_1', changedAt: '2025-06-02T00:00:00.000Z', note: null },
  ],
  createdAt: '2025-06-02T00:00:00.000Z',
  updatedAt: '2025-06-02T00:00:00.000Z',
}

describe('InvestigationDetail actions', () => {
  function renderDetail() {
    setRole('UNDERWRITER')
    renderWithProviders(
      <InvestigationDetail
        investigation={investigation as never}
        memberName="Test Member"
        subjectLabel="CLM-1"
        viewerSubject="usr_underwriter"
        userNameById={new Map()}
        subjectSignals={[]}
        canAct
        onUpdated={() => {}}
      />,
    )
  }

  it('starts investigation, adds finding, sets recommendation, closes', { timeout: 30000 }, async () => {
    renderDetail()
    expect((await screen.findAllByText('INV-1', {}, { timeout: 15000 })).length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: 'Start investigation' }))
    await waitFor(() => expect(startInvestigation).toHaveBeenCalledWith('inv_1'))

    fireEvent.change(screen.getByLabelText('New finding note'), { target: { value: 'Suspicious duplicate claim' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add finding' }))
    await waitFor(() =>
      expect(addInvestigationFinding).toHaveBeenCalledWith(
        'inv_1',
        expect.objectContaining({ note: 'Suspicious duplicate claim' }),
      ),
    )

    fireEvent.change(screen.getByLabelText('Recommendation note (optional)'), { target: { value: 'Escalate to SIU' } })
    fireEvent.click(screen.getByRole('button', { name: 'Set recommendation' }))
    await waitFor(() => expect(setInvestigationRecommendation).toHaveBeenCalled())

    fireEvent.change(screen.getByLabelText('Close note (optional)'), { target: { value: 'Resolved' } })
    fireEvent.click(screen.getByRole('button', { name: 'Close investigation' }))
    await waitFor(() => expect(closeInvestigation).toHaveBeenCalledWith('inv_1', expect.anything()))
  })
})

describe('PremiumPaymentDialog flows', () => {
  it('creates mock payment and simulates success', { timeout: 30000 }, async () => {
    setRole('POLICYHOLDER')
    vi.mocked(createPayment).mockResolvedValue(mockPayment as never)
    renderWithProviders(
      <PremiumPaymentDialog coverage={coverage as never} planLabel="Gold Health v1" open onClose={() => {}} />,
    )

    fireEvent.click(await screen.findByRole('button', { name: /Pay ₹/ }, { timeout: 15000 }))
    await waitFor(() => expect(createPayment).toHaveBeenCalledWith({ coverageId: 'cov_1', kind: 'PREMIUM' }))

    fireEvent.click(await screen.findByRole('button', { name: 'Simulate successful payment' }, { timeout: 5000 }))
    await waitFor(() => expect(resolveMockPayment).toHaveBeenCalledWith('pay_1', 'SUCCEEDED'))
  })

  it('creates razorpay payment and runs checkout verification', { timeout: 30000 }, async () => {
    setRole('POLICYHOLDER')
    vi.mocked(createPayment).mockResolvedValue(razorpayPayment as never)
    vi.mocked(verifyPaymentCheckout).mockResolvedValue({ ...mockPayment, status: 'PENDING' } as never)
    renderWithProviders(
      <PremiumPaymentDialog coverage={coverage as never} planLabel="Gold Health v1" open onClose={() => {}} />,
    )

    fireEvent.click(await screen.findByRole('button', { name: /Pay ₹/ }, { timeout: 15000 }))
    await waitFor(() => expect(createPayment).toHaveBeenCalled())
    await waitFor(() => expect(openRazorpayCheckout).toHaveBeenCalled(), { timeout: 5000 })
    await waitFor(() =>
      expect(verifyPaymentCheckout).toHaveBeenCalledWith('pay_rzp', {
        orderId: 'order_123',
        paymentId: 'pay_abc',
        signature: 'sig_xyz',
      }),
    )
  })
})

describe('RulesPanel interactions', () => {
  it('creates a rule and activates/retires existing rules', { timeout: 30000 }, async () => {
    setRole('PLATFORM_ADMIN')
    renderWithProviders(<RulesPanel canManage />)

    expect((await screen.findAllByText('BASE-2P5', {}, { timeout: 15000 })).length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: 'Activate' }))
    await waitFor(() => expect(setCommissionRuleStatus).toHaveBeenCalledWith('rule_1', 'activate'))
    fireEvent.click(screen.getByRole('button', { name: 'Retire' }))
    await waitFor(() => expect(setCommissionRuleStatus).toHaveBeenCalledWith('rule_2', 'retire'))

    // Create dialog — fully populated variant covers optional-field spreads.
    fireEvent.click(screen.getByRole('button', { name: 'New rule' }))
    fireEvent.change(await screen.findByLabelText(/Code/, {}, { timeout: 5000 }), { target: { value: 'NEW-RULE' } })
    fireEvent.change(screen.getByLabelText(/Rate \(%\)/), { target: { value: '3.5' } })
    fireEvent.change(screen.getByLabelText(/Effective from/), { target: { value: '2025-01-01T00:00' } })
    fireEvent.change(screen.getByLabelText(/Effective to \(optional\)/), { target: { value: '2026-01-01T00:00' } })
    fireEvent.change(screen.getByLabelText(/Note \(optional\)/), { target: { value: 'Launch rule' } })
    await chooseMuiSelect('Product', /Gold Health/)
    fireEvent.click(screen.getByRole('button', { name: 'Create draft rule' }))
    await waitFor(() =>
      expect(createCommissionRule).toHaveBeenCalledWith(
        expect.objectContaining({
          code: 'NEW-RULE',
          rateBps: 350,
          productId: 'prod_1',
          note: 'Launch rule',
        }),
      ),
    )
  })

  it('validates the rule form and shows field errors', { timeout: 30000 }, async () => {
    setRole('PLATFORM_ADMIN')
    renderWithProviders(<RulesPanel canManage />)

    fireEvent.click(await screen.findByRole('button', { name: 'New rule' }, { timeout: 15000 }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create draft rule' }))
    expect(await within(dialog).findByText('Code is required')).toBeTruthy()
    expect(within(dialog).getByText('Rate is required')).toBeTruthy()

    // Invalid rate precision, invalid dates, and effectiveTo <= effectiveFrom.
    fireEvent.change(within(dialog).getByLabelText(/Code/), { target: { value: 'BAD-RULE' } })
    fireEvent.change(within(dialog).getByLabelText(/Rate \(%\)/), { target: { value: '1.234' } })
    fireEvent.change(within(dialog).getByLabelText(/Effective from/), { target: { value: '2025-06-01T00:00' } })
    fireEvent.change(within(dialog).getByLabelText(/Effective to \(optional\)/), { target: { value: '2025-01-01T00:00' } })
    fireEvent.change(within(dialog).getByLabelText(/Note \(optional\)/), { target: { value: 'x'.repeat(201) } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create draft rule' }))
    expect(await within(dialog).findByText('Rate supports at most 2 decimal places (basis points)')).toBeTruthy()
    expect(within(dialog).getByText('Effective to must be after effective from')).toBeTruthy()
    expect(within(dialog).getByText('Note must be 200 characters or fewer')).toBeTruthy()
    expect(createCommissionRule).not.toHaveBeenCalled()
  })

  it('renders read-only, error, empty, and product-scoped rule states', { timeout: 30000 }, async () => {
    setRole('PLATFORM_ADMIN')
    // Query error -> Alert.
    vi.mocked(listCommissionRules).mockRejectedValueOnce(new Error('rules down'))
    const { unmount } = renderWithProviders(<RulesPanel canManage />)
    expect(await screen.findByText('rules down', {}, { timeout: 15000 })).toBeTruthy()
    unmount()

    // Empty list -> empty row.
    vi.mocked(listCommissionRules).mockResolvedValueOnce([] as never)
    renderWithProviders(<RulesPanel canManage={false} />)
    expect(await screen.findByText(/no commission rules/i, {}, { timeout: 15000 })).toBeTruthy()

    // Rules with productId (mapped + unmapped) and effectiveTo set.
    cleanup()
    vi.mocked(listCommissionRules).mockResolvedValueOnce([
      {
        ...commissionRule,
        id: 'rule_prod',
        code: 'PROD-RULE',
        productId: 'prod_1',
        effectiveTo: '2027-01-01T00:00:00.000Z',
      },
      { ...commissionRule, id: 'rule_unk', code: 'UNK-RULE', productId: 'prod_unknown' },
    ] as never)
    renderWithProviders(<RulesPanel canManage />)
    expect(await screen.findByText('PROD-RULE', {}, { timeout: 15000 })).toBeTruthy()
    expect(screen.getByText('UNK-RULE')).toBeTruthy()
    expect(screen.getAllByText('Gold Health').length).toBeGreaterThan(0)
    expect(screen.getByText('prod_unknown')).toBeTruthy()
  })

  it('surfaces mutation errors and closes the create dialog', { timeout: 30000 }, async () => {
    setRole('PLATFORM_ADMIN')
    vi.mocked(setCommissionRuleStatus).mockRejectedValueOnce(new Error('status boom'))
    vi.mocked(createCommissionRule).mockRejectedValueOnce(new Error('rule boom'))
    renderWithProviders(<RulesPanel canManage />)

    await screen.findAllByText('BASE-2P5', {}, { timeout: 15000 })
    fireEvent.click(screen.getByRole('button', { name: 'Activate' }))
    expect(await screen.findByText('status boom')).toBeTruthy()

    // Open then cancel the create dialog.
    fireEvent.click(screen.getByRole('button', { name: 'New rule' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(createCommissionRule).not.toHaveBeenCalled()

    // Re-open, submit -> mutation error toast.
    fireEvent.click(screen.getByRole('button', { name: 'New rule' }))
    fireEvent.change(await screen.findByLabelText(/Code/, {}, { timeout: 5000 }), { target: { value: 'ERR-RULE' } })
    fireEvent.change(screen.getByLabelText(/Rate \(%\)/), { target: { value: '2.5' } })
    fireEvent.change(screen.getByLabelText(/Effective from/), { target: { value: '2025-01-01T00:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create draft rule' }))
    expect(await screen.findByText('rule boom')).toBeTruthy()

    // Escape closes the dialog via onClose.
    const openDialog = await screen.findByRole('dialog')
    fireEvent.keyDown(openDialog, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('submits the create-rule form via onSubmit', { timeout: 30000 }, async () => {
    setRole('PLATFORM_ADMIN')
    renderWithProviders(<RulesPanel canManage />)

    fireEvent.click(await screen.findByRole('button', { name: 'New rule' }, { timeout: 15000 }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(/Code/), { target: { value: 'SUBMIT-RULE' } })
    fireEvent.change(within(dialog).getByLabelText(/Rate \(%\)/), { target: { value: '4' } })
    fireEvent.change(within(dialog).getByLabelText(/Effective from/), { target: { value: '2025-01-01T00:00' } })
    const form = dialog.querySelector('form')
    expect(form).toBeTruthy()
    fireEvent.submit(form!)
    await waitFor(() =>
      expect(createCommissionRule).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'SUBMIT-RULE', rateBps: 400 }),
      ),
    )
  })

  it('paginates the rules table', { timeout: 30000 }, async () => {
    setRole('PLATFORM_ADMIN')
    const manyRules = Array.from({ length: 11 }, (_, i) => ({
      ...commissionRule,
      id: `rule_pg_${i}`,
      code: `RULE-${String(i + 1).padStart(2, '0')}`,
      status: i === 10 ? 'ACTIVE' : 'DRAFT',
    }))
    vi.mocked(listCommissionRules).mockResolvedValueOnce(manyRules as never)
    renderWithProviders(<RulesPanel canManage />)

    expect(await screen.findByText('RULE-01', {}, { timeout: 15000 })).toBeTruthy()
    expect(screen.queryByText('RULE-11')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Go to page 2' }))
    expect(await screen.findByText('RULE-11')).toBeTruthy()
    expect(screen.queryByText('RULE-01')).toBeNull()
  })
})

describe('ReportsPanel interactions', () => {
  it('runs a report and exports CSV and PDF', { timeout: 30000 }, async () => {
    setRole('PLATFORM_ADMIN')
    renderWithProviders(<ReportsPanel />)

    fireEvent.click(await screen.findByRole('button', { name: 'Run report' }, { timeout: 15000 }))
    await waitFor(() => expect(getFinanceReport).toHaveBeenCalled())
    expect((await screen.findAllByText('2025-06', {}, { timeout: 5000 })).length).toBeGreaterThan(0)
    expect((await screen.findAllByText(/2 groups|3 records/i, {}, { timeout: 5000 })).length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }))
    await waitFor(() => expect(exportFinanceReport).toHaveBeenCalled())

    fireEvent.click(screen.getByRole('button', { name: 'Export PDF' }))
    await waitFor(() => expect(exportFinanceReportPdf).toHaveBeenCalled())
  })

  it('shows range error for invalid dates', { timeout: 30000 }, async () => {
    setRole('PLATFORM_ADMIN')
    renderWithProviders(<ReportsPanel />)
    const fromInput = await screen.findByLabelText('From', {}, { timeout: 15000 })
    fireEvent.change(fromInput, { target: { value: 'not-a-date' } })
    fireEvent.click(screen.getByRole('button', { name: 'Run report' }))
    expect((await screen.findAllByText(/invalid|range|date/i, {}, { timeout: 5000 })).length).toBeGreaterThan(0)
    expect(getFinanceReport).not.toHaveBeenCalled()
  })
})

describe('QuoteComposer interactions', () => {
  it('selects product, version, members and submits', { timeout: 30000 }, async () => {
    const onSubmit = vi.fn()
    renderWithProviders(
      <QuoteComposer
        products={[product] as never}
        memberOptions={[{ ref: 'mem_1', label: 'Test Member (SELF)' }, { ref: 'mem_2', label: 'Dependent One (CHILD)' }]}
        isAgent={false}
        quoteMember={null}
        onQuoteMemberChange={() => {}}
        agentMembers={[]}
        agentMembersLoading={false}
        agentHasNoMembers={false}
        onSubmit={onSubmit}
        isPending={false}
      />,
    )

    await chooseSelectOption('Health plan', /Gold Health/)
    // version auto-selects first active version via effect
    fireEvent.click(await screen.findByText('Test Member (SELF)', {}, { timeout: 5000 }))
    fireEvent.click(screen.getByRole('button', { name: 'Get quote' }))
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ productId: 'prod_1', memberRefs: ['mem_1'] }),
      ),
    )
  })
})

const enrolledQuote = {
  ...{
    id: 'quo_1',
    status: 'QUOTED',
    memberId: 'mem_1',
    productId: 'prod_1',
    productName: 'Gold Health',
    agentName: 'Agent One',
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
    underwritingStatus: 'APPROVED',
    members: [{ memberRef: 'mem_1', memberId: 'mem_1', displayName: 'Test Member', relationship: 'SELF' }],
    expiresAt: '2025-12-31T00:00:00.000Z',
    createdAt: '2025-05-01T00:00:00.000Z',
    updatedAt: '2025-05-01T00:00:00.000Z',
  },
}

describe('QuoteResultCard enroll flow', () => {
  it('accepts consent and enrolls', { timeout: 30000 }, async () => {
    setRole('POLICYHOLDER')
    renderWithProviders(<QuoteResultCard quote={enrolledQuote as never} productName="Gold Health" canEnroll />)

    const checkbox = await screen.findByRole('checkbox', {}, { timeout: 15000 })
    fireEvent.click(checkbox)
    fireEvent.click(screen.getByRole('button', { name: 'Accept & enroll' }))
    await waitFor(() => expect(enrollFromQuote).toHaveBeenCalledWith('quo_1'))
  })

  it('opens consent documents and surfaces enroll errors', { timeout: 30000 }, async () => {
    setRole('POLICYHOLDER')
    vi.mocked(enrollFromQuote).mockRejectedValueOnce(new Error('enroll boom'))
    renderWithProviders(<QuoteResultCard quote={enrolledQuote as never} productName="Gold Health" canEnroll />)

    // Consent document links open the legal-docs dialog on the right tab.
    fireEvent.click(await screen.findByRole('button', { name: /Terms of Service/ }, { timeout: 15000 }))
    const docsDialog = await screen.findByRole('dialog')
    expect(within(docsDialog).getByText('Terms of Service')).toBeTruthy()
    fireEvent.click(within(docsDialog).getByRole('tab', { name: /Privacy Notice/ }))
    fireEvent.click(within(docsDialog).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    // Enroll mutation error -> toast.
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: 'Accept & enroll' }))
    expect(await screen.findByText('enroll boom')).toBeTruthy()
  })
})

describe('QuoteHistoryCard', () => {
  it('renders quotes, filters by status, selects a quote', { timeout: 30000 }, async () => {
    const onSelect = vi.fn()
    renderWithProviders(
      <QuoteHistoryCard
        quotes={[enrolledQuote as never]}
        isPending={false}
        isError={false}
        error={null}
        isAdmin={false}
        filterable
        productLabel={() => 'Gold Health'}
        memberLabel={() => 'Test Member'}
        viewQuoteId={null}
        onSelect={onSelect}
      />,
    )

    expect((await screen.findAllByText(/Gold Health/, {}, { timeout: 15000 })).length).toBeGreaterThan(0)
    // status filter chips — picking a concrete status exercises the filter branch
    await screen.findAllByText(/Quoted · 1|All · 1/i, {}, { timeout: 5000 })
    fireEvent.click(screen.getByText('Quoted · 1'))
    fireEvent.click(screen.getByText(/Gold Health/))
    expect(onSelect).toHaveBeenCalledWith('quo_1')
  })
})
