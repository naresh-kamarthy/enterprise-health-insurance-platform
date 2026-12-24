import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PlatformRole } from '@ehim/contracts'
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider'
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs'
import { DashboardPage } from '@/features/dashboard/DashboardPage'
import { useDashboardData } from '@/features/dashboard/dashboardData'
import { useServiceSocket } from '@/shared/lib/useServiceSocket'
import { useAuthStore } from '@/features/auth/authStore'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ToastProvider } from '@/shared/components/Toast'
import { MemoryRouter } from 'react-router'
import { Suspense } from 'react'

vi.mock('@/features/dashboard/dashboardData', () => ({
  useDashboardData: vi.fn(),
}))
vi.mock('@/shared/lib/useServiceSocket', () => ({
  useServiceSocket: vi.fn(),
}))
vi.mock('@/features/dashboard/OperationsDashboard', () => ({
  OperationsDashboard: () => <div>ops-dashboard</div>,
}))
vi.mock('@/features/dashboard/PolicyholderDashboard', () => ({
  PolicyholderDashboard: () => <div>policyholder-dashboard</div>,
}))
vi.mock('@/features/dashboard/ProviderStaffDashboard', () => ({
  ProviderStaffDashboard: () => <div>provider-dashboard</div>,
}))
vi.mock('@/features/dashboard/AgentDashboard', () => ({
  AgentDashboard: () => <div>agent-dashboard</div>,
}))
vi.mock('@/features/dashboard/UnderwriterDashboard', () => ({
  UnderwriterDashboard: () => <div>underwriter-dashboard</div>,
}))
vi.mock('@/features/dashboard/ClaimsAnalystDashboard', () => ({
  ClaimsAnalystDashboard: () => <div>analyst-dashboard</div>,
}))
vi.mock('@/features/dashboard/PlatformAdminDashboard', () => ({
  PlatformAdminDashboard: () => <div>platform-admin-dashboard</div>,
}))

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

function renderPage() {
  return render(
    <LocalizationProvider dateAdapter={AdapterDayjs}>
      <QueryClientProvider client={new QueryClient()}>
        <ToastProvider>
          <MemoryRouter>
            <Suspense fallback={null}>
              <DashboardPage />
            </Suspense>
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>
    </LocalizationProvider>,
  )
}

const staffData = {
  isSelf: false,
  canIntake: true,
  paData: [{ id: 'pa_1' }],
  claimsData: [{ id: 'clm_1' }],
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  useAuthStore.setState({ accessToken: null, principal: null, isHydrating: false })
})

describe('DashboardPage', () => {
  it('renders the policyholder dashboard and member socket for self roles', () => {
    setRole('POLICYHOLDER')
    vi.mocked(useDashboardData).mockReturnValue({ isSelf: true } as never)
    renderPage()
    expect(screen.getByText('policyholder-dashboard')).toBeTruthy()
    const memberCall = vi
      .mocked(useServiceSocket)
      .mock.calls.find(([args]) => (args as { eventName?: string })?.eventName === 'member.event')
    expect(memberCall).toBeTruthy()
  })

  it.each([
    ['PROVIDER_STAFF', 'provider-dashboard'],
    ['AGENT', 'agent-dashboard'],
    ['UNDERWRITER', 'underwriter-dashboard'],
    ['CLAIMS_ANALYST', 'analyst-dashboard'],
    ['PLATFORM_ADMIN', 'platform-admin-dashboard'],
  ] as const)('renders %s dashboard', (role, expected) => {
    setRole(role)
    vi.mocked(useDashboardData).mockReturnValue(staffData as never)
    renderPage()
    expect(screen.getByText(expected)).toBeTruthy()
  })

  it('falls back to the operations dashboard for unmatched staff principals', () => {
    setRole('POLICYHOLDER')
    vi.mocked(useDashboardData).mockReturnValue(staffData as never)
    renderPage()
    expect(screen.getByText('ops-dashboard')).toBeTruthy()
  })

  it('subscribes to intake records when the claims socket connects', () => {
    setRole('PLATFORM_ADMIN')
    vi.mocked(useDashboardData).mockReturnValue(staffData as never)
    renderPage()

    const intakeCall = vi
      .mocked(useServiceSocket)
      .mock.calls.find(
        ([args]) => (args as { eventName?: string })?.eventName === 'intake.update',
      )
    expect(intakeCall).toBeTruthy()
    const socket = { emit: vi.fn() }
    ;(intakeCall![0] as { onConnect: (s: unknown) => void }).onConnect(socket)
    expect(socket.emit).toHaveBeenCalledWith('subscribe', { kind: 'claim', id: 'clm_1' })
    expect(socket.emit).toHaveBeenCalledWith('subscribe', { kind: 'priorAuthorization', id: 'pa_1' })
  })
})
