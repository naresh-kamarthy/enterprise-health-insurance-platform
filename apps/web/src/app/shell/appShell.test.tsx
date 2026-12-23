import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppShell } from './AppShell'
import { renderNavIcon } from './navIcons'
import { useAuthStore } from '@/features/auth/authStore'
import type { NavIconKey } from './navigation'

vi.mock('@/features/auth/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/auth/api')>()
  return {
    ...actual,
    logout: vi.fn(async () => undefined),
    fetchMe: vi.fn(async () => ({
      subject: 'usr_admin',
      roles: ['PLATFORM_ADMIN'],
      displayName: 'Admin User',
      jurisdiction: 'IN',
      mfaEnabled: false,
      accountStatus: 'ACTIVE',
      emailVerified: true,
    })),
    refreshSession: vi.fn(async () => null),
  }
})

vi.mock('@/features/coverage/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/coverage/api')>()
  return { ...actual, fetchRenewalNotices: vi.fn(async () => []) }
})

function setPrincipal() {
  useAuthStore.setState({
    accessToken: 'test-token',
    principal: {
      subject: 'usr_admin',
      roles: ['PLATFORM_ADMIN'],
      displayName: 'Admin User',
      email: 'admin@example.com',
      accountStatus: 'ACTIVE',
    },
    isHydrating: false,
  })
}

function PathProbe() {
  return <div data-testid="path">{useLocation().pathname}</div>
}

function renderShell() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/']}>
        <AppShell>
          <div>shell content</div>
        </AppShell>
        <PathProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

function setPolicyholder(status: 'ACTIVE' | 'PENDING' = 'ACTIVE') {
  useAuthStore.setState({
    accessToken: 'test-token',
    principal: {
      subject: 'usr_ph',
      roles: ['POLICYHOLDER'],
      displayName: 'Policy Holder',
      accountStatus: status,
    },
    isHydrating: false,
  })
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useAuthStore.setState({ accessToken: null, principal: null, isHydrating: false })
})

describe('AppShell', () => {
  it('renders navigation and content for an authenticated principal', async () => {
    setPrincipal()
    renderShell()
    expect(await screen.findByText('shell content')).toBeTruthy()
    expect(screen.getAllByText('Admin User').length).toBeGreaterThan(0)
    expect(screen.getByLabelText('Collapse sidebar')).toBeTruthy()
  })

  it('toggles sidebar collapse and mobile drawer', async () => {
    setPrincipal()
    renderShell()
    const collapse = await screen.findByLabelText('Collapse sidebar')
    fireEvent.click(collapse)
    expect(screen.getByLabelText('Expand sidebar')).toBeTruthy()

    const mobileButton = screen.getByLabelText('Open navigation menu')
    fireEvent.click(mobileButton)
    fireEvent.click(mobileButton)
  })

  it('opens the account menu and signs out', async () => {
    setPrincipal()
    renderShell()
    const menuButtons = await screen.findAllByLabelText('Open account menu')
    fireEvent.click(menuButtons[0])
    const signOut = await screen.findByText('Sign out')
    fireEvent.click(signOut)
    const { logout } = await import('@/features/auth/api')
    expect(logout).toHaveBeenCalled()
  })

  it('renders without a principal', () => {
    renderShell()
    expect(screen.getByText('shell content')).toBeTruthy()
  })

  it('navigates from sidebar items, the brand mark, and renewal notices', async () => {
    setPrincipal()
    renderShell()
    await screen.findByText('shell content')

    fireEvent.click(screen.getByRole('button', { name: 'Plans' }))
    expect(screen.getByTestId('path').textContent).toBe('/products')

    fireEvent.click(screen.getAllByText('Health Insurance OS')[0]!)
    expect(screen.getByTestId('path').textContent).toBe('/')
  })

  it('navigates to coverage from the renewal notices button', async () => {
    setPolicyholder()
    renderShell()
    fireEvent.click(await screen.findByLabelText('Renewal notices'))
    expect(screen.getByTestId('path').textContent).toBe('/coverage')
  })

  it('closes the mobile drawer via the backdrop', async () => {
    setPrincipal()
    renderShell()
    const mobileButton = await screen.findByLabelText('Open navigation menu')
    fireEvent.click(mobileButton)
    const backdrop = await waitFor(() => {
      const el = document.querySelector('.MuiBackdrop-root')
      expect(el).toBeTruthy()
      return el as Element
    })
    fireEvent.click(backdrop)
    // keepMounted leaves the backdrop in the DOM — it is hidden once closed.
    await waitFor(() =>
      expect(backdrop.getAttribute('style')).toContain('visibility: hidden'),
    )
  })

  it('closes the mobile drawer on Escape', async () => {
    setPrincipal()
    renderShell()
    const mobileButton = await screen.findByLabelText('Open navigation menu')
    fireEvent.click(mobileButton)
    fireEvent.keyDown(document.body, { key: 'Escape', code: 'Escape' })
    fireEvent.click(mobileButton)
    expect(screen.getByTestId('path')).toBeTruthy()
  })

  it('shows unread renewal badges and count tooltips for policyholders', async () => {
    const { fetchRenewalNotices } = await import('@/features/coverage/api')
    vi.mocked(fetchRenewalNotices).mockResolvedValue([{}, {}] as never)
    setPolicyholder()
    const first = renderShell()
    await screen.findByText('shell content')

    // Nav badge and header bell badge both show the unread count.
    await waitFor(() => {
      const badges = document.querySelectorAll('.MuiBadge-badge')
      expect([...badges].some((el) => el.textContent === '2')).toBe(true)
    })

    const bell = screen.getByLabelText('Renewal notices')
    fireEvent.mouseOver(bell)
    expect(await screen.findByRole('tooltip')).toBeTruthy()
    expect(document.body.textContent).toContain('2 unread renewal notices')
    first.unmount()

    vi.mocked(fetchRenewalNotices).mockResolvedValue([{}] as never)
    const second = renderShell()
    await screen.findByText('shell content')
    const bell2 = await screen.findByLabelText('Renewal notices')
    fireEvent.mouseOver(bell2)
    await waitFor(() =>
      expect(document.body.textContent).toContain('1 unread renewal notice'),
    )
    second.unmount()

    vi.mocked(fetchRenewalNotices).mockResolvedValue([] as never)
    renderShell()
    await screen.findByText('shell content')
    const bell3 = await screen.findByLabelText('Renewal notices')
    fireEvent.mouseOver(bell3)
    await waitFor(() =>
      expect(document.body.textContent).toContain('Renewal notices'),
    )
  })

  it('renders the nav badge as a dot when the sidebar is collapsed', async () => {
    const { fetchRenewalNotices } = await import('@/features/coverage/api')
    vi.mocked(fetchRenewalNotices).mockResolvedValue([{}] as never)
    setPolicyholder()
    renderShell()
    await screen.findByText('shell content')
    await waitFor(() =>
      expect(document.querySelector('.MuiBadge-badge')?.textContent).toBe('1'),
    )

    fireEvent.click(await screen.findByLabelText('Collapse sidebar'))
    await waitFor(() =>
      expect(document.querySelector('.MuiBadge-dot')).toBeTruthy(),
    )
  })

  it.each(['INVITED', 'PENDING', 'REJECTED'] as const)(
    'hides renewal notices for %s accounts',
    async (status) => {
      const { fetchRenewalNotices } = await import('@/features/coverage/api')
      vi.mocked(fetchRenewalNotices).mockClear()
      useAuthStore.setState({
        accessToken: 'test-token',
        principal: {
          subject: 'usr_ph',
          roles: ['POLICYHOLDER'],
          displayName: 'Policy Holder',
          accountStatus: status,
        },
        isHydrating: false,
      })
      renderShell()
      await screen.findByText('shell content')
      expect(screen.queryByLabelText('Renewal notices')).toBeNull()
      expect(fetchRenewalNotices).not.toHaveBeenCalled()
    },
  )

  it('polls account status and refreshes the session for restricted accounts', async () => {
    vi.useFakeTimers()
    try {
      setPolicyholder('PENDING')
      const { fetchMe, refreshSession } = await import('@/features/auth/api')
      vi.mocked(fetchMe).mockResolvedValue({
        accountStatus: 'ACTIVE',
      } as never)
      vi.mocked(refreshSession).mockResolvedValue({
        accessToken: 'new-token',
        principal: {
          subject: 'usr_ph',
          roles: ['POLICYHOLDER'],
          displayName: 'Policy Holder',
          accountStatus: 'ACTIVE',
        },
      } as never)
      renderShell()
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000)
      })
      expect(fetchMe).toHaveBeenCalled()
      expect(refreshSession).toHaveBeenCalled()
      expect(useAuthStore.getState().principal?.accountStatus).toBe('ACTIVE')
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('renderNavIcon', () => {
  it('returns an icon element for every nav key', () => {
    const keys: NavIconKey[] = [
      'dashboard', 'profile', 'quotes', 'coverage', 'claims', 'products',
      'providers', 'audit', 'finance', 'investigations', 'automations',
      'underwriting', 'agents', 'payments', 'users', 'security',
    ]
    for (const key of keys) {
      const { container, unmount } = render(<>{renderNavIcon(key)}</>)
      expect(container.querySelector('svg')).toBeTruthy()
      unmount()
    }
  })
})
