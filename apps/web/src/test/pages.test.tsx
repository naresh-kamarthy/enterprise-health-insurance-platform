import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import type { PlatformRole } from '@ehim/contracts'
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider'
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/features/auth/authStore'
import { SecurityPage } from '@/features/auth/SecurityPage'
import { ProductsPage } from '@/features/products/ProductsPage'
import { ProvidersPage } from '@/features/providers/ProvidersPage'
import { ToastProvider } from '@/shared/components/Toast'

function setRole(role: PlatformRole) {
  useAuthStore.setState({
    accessToken: 'test-token',
    principal: {
      subject: `usr_${role.toLowerCase()}`,
      roles: [role],
      displayName: `Test ${role}`,
    },
    isHydrating: false,
  })
}

function renderPage(ui: React.ReactNode) {
  return render(
    <LocalizationProvider dateAdapter={AdapterDayjs}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ToastProvider>
          <MemoryRouter>{ui}</MemoryRouter>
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

describe('role-scoped UI pages', () => {
  it('shows catalogue authoring controls for UNDERWRITER and hides them for POLICYHOLDER', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/api/v1/products')) {
        return new Response(JSON.stringify({ products: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (url.includes('/api/v1/coverage/renewal-notices')) {
        return new Response(JSON.stringify({ notices: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      return new Response('{}', { status: 404 })
    }))

    setRole('UNDERWRITER')
    renderPage(<ProductsPage />)
    expect(await screen.findByRole('button', { name: 'New health plan' })).toBeTruthy()

    cleanup()
    setRole('POLICYHOLDER')
    renderPage(<ProductsPage />)
    expect(await screen.findByRole('heading', { name: 'Health plans' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'New health plan' })).toBeNull()
  })

  it('shows provider registration form for PROVIDER_STAFF when no organization exists', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/api/v1/providers/me')) {
        return new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Provider organization not found' } }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (url.includes('/api/v1/providers')) {
        return new Response(JSON.stringify({ providers: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      return new Response('{}', { status: 404 })
    }))

    setRole('PROVIDER_STAFF')
    renderPage(<ProvidersPage />)
    expect(await screen.findByRole('button', { name: 'Register provider' })).toBeTruthy()
  })

  it('renders MFA setup and session management in SecurityPage', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/api/v1/auth/me')) {
        return new Response(JSON.stringify({
          subject: 'usr_agent',
          roles: ['AGENT'],
          displayName: 'Test AGENT',
          jurisdiction: 'IN',
          mfaEnabled: false,
          accountStatus: 'ACTIVE',
          emailVerified: true,
        }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      }
      if (url.endsWith('/api/v1/auth/sessions')) {
        return new Response(JSON.stringify({
          sessions: [
            {
              id: 'ses_123',
              createdAt: '2026-12-12T00:00:00.000Z',
              expiresAt: '2026-12-19T00:00:00.000Z',
              userAgent: null,
              ipAddress: null,
              isCurrent: false,
            },
          ],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      }
      return new Response('{}', { status: 404 })
    }))

    setRole('AGENT')
    renderPage(<SecurityPage />)
    expect(await screen.findByRole('button', { name: 'Set up authenticator app' })).toBeTruthy()
    expect(await screen.findByText('Session ses_123')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'End session' })).toBeTruthy()
  })
})
