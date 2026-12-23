import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '@/app/App'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('authentication flow', () => {
  it('redirects unauthenticated users to login and signs in with test credentials', { timeout: 20000 }, async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/api/v1/auth/login')) {
        return new Response(JSON.stringify({
          accessToken: 'test-token',
          tokenType: 'Bearer',
          expiresIn: 900,
          principal: {
            subject: 'usr_member_test',
            roles: ['POLICYHOLDER'],
            displayName: 'Test Policyholder',
          },
        }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      }

      return new Response('{}', { status: 404 })
    }))

    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(await screen.findByRole('heading', { name: 'Welcome back' }, { timeout: 15000 })).toBeTruthy()

    fireEvent.change(await screen.findByLabelText(/Email/, {}, { timeout: 15000 }), { target: { value: 'member@example.com' } })
    fireEvent.change(screen.getByLabelText(/Password/), { target: { value: 'TestPassword123!' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByText('Needs attention', {}, { timeout: 15000 })).toBeTruthy()
    await waitFor(() => expect(screen.getAllByText(/Test Policyholder/).length).toBeGreaterThan(0))
  })

  it('shows the MFA challenge and completes verification', { timeout: 20000 }, async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method ?? 'GET'

      if (url.endsWith('/api/v1/auth/refresh')) {
        return new Response(JSON.stringify({ error: { code: 'REFRESH_TOKEN_MISSING', message: 'missing' } }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        })
      }

      if (url.endsWith('/api/v1/auth/login') && method === 'POST') {
        return new Response(JSON.stringify({
          mfaRequired: true,
          mfaToken: 'mfa-token',
          expiresIn: 300,
        }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      }

      if (url.endsWith('/api/v1/auth/mfa/verify-login') && method === 'POST') {
        return new Response(JSON.stringify({
          accessToken: 'mfa-access-token',
          tokenType: 'Bearer',
          expiresIn: 900,
          principal: {
            subject: 'usr_member_test',
            roles: ['POLICYHOLDER'],
            displayName: 'Test Policyholder',
          },
        }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      }

      return new Response('{}', { status: 404 })
    }))

    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    )

    fireEvent.change(await screen.findByLabelText(/Email/, {}, { timeout: 15000 }), { target: { value: 'member@example.com' } })
    fireEvent.change(screen.getByLabelText(/Password/), { target: { value: 'TestPassword123!' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('heading', { name: /Verify multi-factor authentication/ }, { timeout: 15000 })).toBeTruthy()

    fireEvent.change(await screen.findByRole('textbox', { name: /Authenticator code/ }, { timeout: 15000 }), { target: { value: '123456' } })
    await waitFor(() => {
      expect(screen.findByText('Needs attention', {}, { timeout: 15000 })).toBeTruthy()
    })
  })
})
