import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { Suspense } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PlatformRole } from '@ehim/contracts'
import { AppRoutes, RouteLoadingFallback } from '@/app/routes'
import { useAuthStore } from '@/features/auth/authStore'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const stub = (name: string) => ({ [name]: () => <div>{name}</div> })

vi.mock('@/features/auth/LoginPage', () => stub('LoginPage'))
vi.mock('@/features/dashboard/DashboardPage', () => stub('DashboardPage'))
vi.mock('@/features/members/MemberProfilePage', () => stub('MemberProfilePage'))
vi.mock('@/features/quotes/QuotePage', () => stub('QuotePage'))
vi.mock('@/features/coverage/CoveragePage', () => stub('CoveragePage'))
vi.mock('@/features/claims/ClaimsPage', () => stub('ClaimsPage'))
vi.mock('@/features/products/ProductsPage', () => stub('ProductsPage'))
vi.mock('@/features/providers/ProvidersPage', () => stub('ProvidersPage'))
vi.mock('@/features/admin/AuditEventsPage', () => stub('AuditEventsPage'))
vi.mock('@/features/finance/FinancePage', () => stub('FinancePage'))
vi.mock('@/features/investigations/InvestigationsPage', () => stub('InvestigationsPage'))
vi.mock('@/features/workflows/WorkflowsPage', () => stub('WorkflowsPage'))
vi.mock('@/features/underwriting/UnderwritingPage', () => stub('UnderwritingPage'))
vi.mock('@/features/agents/AgentsPage', () => stub('AgentsPage'))
vi.mock('@/features/payments/PaymentsPage', () => stub('PaymentsPage'))
vi.mock('@/features/auth/SecurityPage', () => stub('SecurityPage'))
vi.mock('@/features/auth/RegisterPage', () => stub('RegisterPage'))
vi.mock('@/features/auth/VerifyEmailPage', () => stub('VerifyEmailPage'))
vi.mock('@/features/auth/ForgotPasswordPage', () => stub('ForgotPasswordPage'))
vi.mock('@/features/auth/ResetPasswordPage', () => stub('ResetPasswordPage'))
vi.mock('@/features/admin/AdminUsersPage', () => stub('AdminUsersPage'))

function setRole(role: PlatformRole, extra: PlatformRole[] = []) {
  useAuthStore.setState({
    accessToken: 'test-token',
    principal: {
      subject: `usr_${role.toLowerCase()}`,
      roles: [role, ...extra],
      displayName: `Test ${role}`,
      accountStatus: 'ACTIVE',
    },
    isHydrating: false,
  })
}

function renderAt(path: string) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Suspense fallback={<RouteLoadingFallback />}>
          <AppRoutes />
        </Suspense>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const routes: [string, PlatformRole, string][] = [
  ['/login', 'POLICYHOLDER', 'LoginPage'],
  ['/register', 'POLICYHOLDER', 'RegisterPage'],
  ['/forgot-password', 'POLICYHOLDER', 'ForgotPasswordPage'],
  ['/reset-password', 'POLICYHOLDER', 'ResetPasswordPage'],
  ['/', 'POLICYHOLDER', 'DashboardPage'],
  ['/account/security', 'POLICYHOLDER', 'SecurityPage'],
  ['/verify-email', 'POLICYHOLDER', 'VerifyEmailPage'],
  ['/profile', 'POLICYHOLDER', 'MemberProfilePage'],
  ['/quotes', 'POLICYHOLDER', 'QuotePage'],
  ['/coverage', 'POLICYHOLDER', 'CoveragePage'],
  ['/claims', 'POLICYHOLDER', 'ClaimsPage'],
  ['/investigations', 'CLAIMS_ANALYST', 'InvestigationsPage'],
  ['/automations', 'PLATFORM_ADMIN', 'WorkflowsPage'],
  ['/underwriting', 'UNDERWRITER', 'UnderwritingPage'],
  ['/products', 'POLICYHOLDER', 'ProductsPage'],
  ['/providers', 'PROVIDER_STAFF', 'ProvidersPage'],
  ['/finance', 'PLATFORM_ADMIN', 'FinancePage'],
  ['/agents', 'PLATFORM_ADMIN', 'AgentsPage'],
  ['/payments', 'PLATFORM_ADMIN', 'PaymentsPage'],
  ['/admin/audit', 'PLATFORM_ADMIN', 'AuditEventsPage'],
  ['/admin/users', 'PLATFORM_ADMIN', 'AdminUsersPage'],
]

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  useAuthStore.setState({ accessToken: null, principal: null, isHydrating: false })
})

describe('AppRoutes', () => {
  it.each(routes)('renders %s for %s', async (path, role, page) => {
    if (path !== '/login' && !path.startsWith('/register') && !path.startsWith('/forgot') && !path.startsWith('/reset')) {
      setRole(role)
    }
    renderAt(path)
    expect(await screen.findByText(page)).toBeTruthy()
  })

  it('renders the not-found page with working actions', async () => {
    setRole('POLICYHOLDER')
    renderAt('/does-not-exist')
    expect(await screen.findByText('Page not found')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Go back' }))
    expect(screen.getByRole('link', { name: 'Go to dashboard' })).toBeTruthy()
  })
})
