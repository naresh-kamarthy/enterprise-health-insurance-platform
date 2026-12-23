import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import type { PlatformRole, Principal } from '@ehim/contracts'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/features/auth/authStore'
import { ProtectedRoute } from '@/features/auth/ProtectedRoute'
import { CoveragePage } from '@/features/coverage/CoveragePage'
import { AppShell } from './AppShell'
import { AUDIT_ROLES, getNavItemsForPrincipal, QUOTE_ROLES } from './navigation'

function setTestPrincipal(roles: PlatformRole[]) {
  const principal: Principal = {
    subject: `usr_${roles[0].toLowerCase()}`,
    roles,
    displayName: `Test ${roles[0]}`,
  }
  useAuthStore.setState({
    accessToken: 'test-access-token',
    principal,
    isHydrating: false,
  })
  return principal
}

function renderWithQuery(ui: React.ReactNode, initialEntries = ['/']) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useAuthStore.setState({ accessToken: null, principal: null, isHydrating: false })
})

describe('role-based navigation and route access', () => {
  it('computes authorized menu paths for every platform role', () => {
    const cases: Array<{ role: PlatformRole; expectedPaths: string[] }> = [
      { role: 'POLICYHOLDER', expectedPaths: ['/', '/profile', '/quotes', '/coverage', '/claims', '/products', '/providers', '/payments', '/account/security'] },
      { role: 'PROVIDER_STAFF', expectedPaths: ['/', '/coverage', '/claims', '/products', '/providers', '/account/security'] },
      { role: 'AGENT', expectedPaths: ['/', '/quotes', '/coverage', '/claims', '/products', '/providers', '/agents', '/account/security'] },
      { role: 'UNDERWRITER', expectedPaths: ['/', '/coverage', '/claims', '/investigations', '/automations', '/underwriting', '/products', '/providers', '/account/security'] },
      { role: 'CLAIMS_ANALYST', expectedPaths: ['/', '/claims', '/investigations', '/automations', '/products', '/account/security'] },
      { role: 'PLATFORM_ADMIN', expectedPaths: ['/', '/quotes', '/coverage', '/claims', '/investigations', '/automations', '/underwriting', '/products', '/providers', '/agents', '/finance', '/payments', '/admin/users', '/admin/audit', '/account/security'] },
    ]

    for (const { role, expectedPaths } of cases) {
      const paths = getNavItemsForPrincipal({
        subject: 'usr_test',
        roles: [role],
        displayName: 'Test User',
      }).map((item) => item.path)
      expect(paths).toEqual(expectedPaths)
    }
  })

  it('limits navigation to profile, quotes, and security for pending policyholders', () => {
    const pendingPaths = getNavItemsForPrincipal({
      subject: 'usr_pending',
      roles: ['POLICYHOLDER'],
      displayName: 'Pending User',
      accountStatus: 'PENDING',
    }).map((item) => item.path)
    expect(pendingPaths).toEqual(['/profile', '/quotes'])

    const rejectedPaths = getNavItemsForPrincipal({
      subject: 'usr_rejected',
      roles: ['POLICYHOLDER'],
      displayName: 'Rejected User',
      accountStatus: 'REJECTED',
    }).map((item) => item.path)
    expect(rejectedPaths).toEqual(['/profile'])

    const invitedPaths = getNavItemsForPrincipal({
      subject: 'usr_invited',
      roles: ['POLICYHOLDER'],
      displayName: 'Invited User',
      accountStatus: 'INVITED',
    }).map((item) => item.path)
    expect([...invitedPaths].sort()).toEqual(['/account/security', '/profile'])
  })

  it('hides restricted menus and skips renewal-notice polling for non-policyholder roles', () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ notices: [] }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    setTestPrincipal(['CLAIMS_ANALYST'])
    renderWithQuery(
      <AppShell title="Claims Workspace">
        <div>Content</div>
      </AppShell>,
    )

    expect(screen.getAllByRole('button', { name: 'Dashboard' }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('button', { name: 'Plans' }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('button', { name: 'Investigations' }).length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: 'Quotes & Rating' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Coverage & Renewals' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Providers' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Audit Log' })).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('polls unread renewal notices for POLICYHOLDER role', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ notices: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    setTestPrincipal(['POLICYHOLDER'])
    renderWithQuery(
      <AppShell title="Member Workspace">
        <div>Content</div>
      </AppShell>,
    )

    expect(screen.getAllByRole('button', { name: 'Quotes & Rating' }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('button', { name: 'Coverage & Renewals' }).length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: 'Audit Log' })).toBeNull()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/coverage/renewal-notices?unreadOnly=true',
      expect.any(Object),
    )
  })

  it('denies access in ProtectedRoute when role is not allowed', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ notices: [] }), { status: 200 })))
    setTestPrincipal(['PROVIDER_STAFF'])

    renderWithQuery(
      <Routes>
        <Route element={<ProtectedRoute allowedRoles={QUOTE_ROLES} />}>
          <Route path="/quotes" element={<div>Quote screen</div>} />
        </Route>
      </Routes>,
      ['/quotes'],
    )

    expect(await screen.findByRole('heading', { name: 'Access restricted' })).toBeTruthy()
    expect(screen.queryByText('Quote screen')).toBeNull()
  })

  it('allows access in ProtectedRoute when role is permitted', async () => {
    setTestPrincipal(['PLATFORM_ADMIN'])

    renderWithQuery(
      <Routes>
        <Route element={<ProtectedRoute allowedRoles={AUDIT_ROLES} />}>
          <Route path="/admin/audit" element={<div>Audit screen</div>} />
        </Route>
      </Routes>,
      ['/admin/audit'],
    )

    expect(await screen.findByText('Audit screen')).toBeTruthy()
  })

  it('renders provider coverage verification for PROVIDER_STAFF without member or renewal endpoints', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/api/v1/products')) {
        return new Response(JSON.stringify({ products: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      return new Response('{}', { status: 404 })
    })
    vi.stubGlobal('fetch', fetchMock)

    setTestPrincipal(['PROVIDER_STAFF'])
    renderWithQuery(<CoveragePage />)

    expect(await screen.findByText('Patient coverage verification')).toBeTruthy()
    expect(await screen.findByText('Verification checklist')).toBeTruthy()
    expect(await screen.findByText('Ready to bill?')).toBeTruthy()

    const calledUrls = fetchMock.mock.calls.map(([url]) => String(url))
    expect(calledUrls.some((url) => url.includes('/api/v1/coverage/me'))).toBe(false)
    expect(calledUrls.some((url) => url.includes('/api/v1/coverage/renewal-notices'))).toBe(false)
    expect(calledUrls.some((url) => url.includes('/api/v1/coverage/renewals/due'))).toBe(false)
  })
})
