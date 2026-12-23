import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { Suspense } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes, RouteLoadingFallback } from './routes'
import { useAuthStore } from '@/features/auth/authStore'
import { ToastProvider } from '@/shared/components/Toast'

vi.mock('@/features/auth/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/auth/api')>()
  return {
    ...actual,
    login: vi.fn(async () => ({
      accessToken: 'token-1',
      refreshToken: 'refresh-1',
      expiresIn: 900,
      principal: {
        subject: 'usr_ph',
        roles: ['POLICYHOLDER'],
        displayName: 'Test Holder',
        accountStatus: 'ACTIVE',
      },
    })),
    verifyMfaLogin: vi.fn(async () => null),
    logout: vi.fn(async () => undefined),
    fetchMe: vi.fn(async () => ({
      subject: 'usr_ph',
      roles: ['POLICYHOLDER'],
      displayName: 'Test Holder',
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

function renderAt(path: string) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <MemoryRouter initialEntries={[path]}>
          <Suspense fallback={<RouteLoadingFallback />}>
            <AppRoutes />
          </Suspense>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useAuthStore.setState({ accessToken: null, principal: null, isHydrating: false })
})

describe('AppRoutes', () => {
  it('renders the 404 page for unknown routes', async () => {
    renderAt('/no-such-page')
    expect(await screen.findByText('Page not found')).toBeTruthy()
    expect(screen.getByText('Go to dashboard')).toBeTruthy()
  })

  it('redirects unauthenticated users from / to /login', { timeout: 20000 }, async () => {
    renderAt('/')
    expect(await screen.findByRole('button', { name: /sign in/i }, { timeout: 15000 })).toBeTruthy()
  })

  it('renders LoginPage and submits credentials', async () => {
    renderAt('/login')
    const email = await screen.findByLabelText(/email/i)
    const password = screen.getByPlaceholderText('Enter your password')
    fireEvent.change(email, { target: { value: 'user@example.com' } })
    fireEvent.change(password, { target: { value: 'password123' } })
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }))
    await vi.waitFor(() => {
      expect(useAuthStore.getState().accessToken).toBe('token-1')
    })
  })

  it('shows access-restricted for a role without route permission', async () => {
    useAuthStore.setState({
      accessToken: 't',
      principal: {
        subject: 'usr_ph',
        roles: ['POLICYHOLDER'],
        displayName: 'Test Holder',
        accountStatus: 'ACTIVE',
      },
      isHydrating: false,
    })
    renderAt('/finance')
    expect((await screen.findAllByText('Access restricted')).length).toBeGreaterThan(0)
    expect(screen.getByText('Return to dashboard')).toBeTruthy()
  })
})
