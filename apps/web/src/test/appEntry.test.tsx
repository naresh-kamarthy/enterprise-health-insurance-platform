import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AppProviders from '@/app/AppProviders'
import { stubFetch } from './helpers'
import { theme } from '@/theme/theme'

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('app entry', () => {
  it('boots the application into #root', async () => {
    stubFetch(() => new Response('{}', { status: 404 }))
    const root = document.createElement('div')
    root.id = 'root'
    document.body.appendChild(root)

    await import('@/main')

    // The lazy AppProviders chunk resolves and replaces the boot fallback.
    await waitFor(
      () => {
        expect(screen.queryByLabelText('Starting CareShield')).toBeNull()
      },
      { timeout: 15000 },
    )
    expect(root.innerHTML.length).toBeGreaterThan(0)
  }, 30000)

  it('renders the AppProviders composition (router + toasts + app)', async () => {
    stubFetch(() => new Response('{}', { status: 404 }))
    const { container } = render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AppProviders />
      </QueryClientProvider>,
    )
    await waitFor(() => expect(container.innerHTML.length).toBeGreaterThan(0), {
      timeout: 15000,
    })
    // The unauthenticated app lands on the login page.
    expect(await screen.findByText('Welcome back', {}, { timeout: 15000 })).toBeTruthy()
  }, 30000)

  it('mounts the router under the Vite base path when one is configured', async () => {
    vi.stubEnv('BASE_URL', '/careshield/')
    vi.resetModules()
    // jsdom starts at / — move inside the basename or the router renders nothing.
    window.history.replaceState({}, '', '/careshield/login')
    stubFetch(() => new Response('{}', { status: 404 }))
    const { default: PrefixedProviders } = await import('@/app/AppProviders')
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <PrefixedProviders />
      </QueryClientProvider>,
    )
    // Links rendered by the router carry the /careshield basename.
    const link = await screen.findByRole('link', { name: /create a policyholder account/i }, { timeout: 15000 })
    expect(link.getAttribute('href')).toMatch(/^\/careshield\//)
    vi.unstubAllEnvs()
    window.history.replaceState({}, '', '/')
  }, 30000)

  it('throws when the #root element is missing', async () => {
    vi.resetModules()
    await expect(import('@/main')).rejects.toThrow('Root element was not found')
  })

  it('exposes the theme palette and component overrides', () => {
    expect(theme.palette.primary.main).toBe('#2f4ecb')
    expect(theme.shape.borderRadius).toBe(12)
    expect(theme.components?.MuiButton).toBeTruthy()
  })
})
