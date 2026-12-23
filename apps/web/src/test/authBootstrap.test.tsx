import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AuthBootstrap } from '@/features/auth/AuthBootstrap'
import { refreshSession } from '@/features/auth/api'
import { useAuthStore } from '@/features/auth/authStore'
import { renderWithProviders } from './helpers'

vi.mock('@/features/auth/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/auth/api')>()
  return { ...actual, refreshSession: vi.fn() }
})

describe('AuthBootstrap', () => {
  it('clears the session and renders children when refresh fails', async () => {
    vi.mocked(refreshSession).mockRejectedValueOnce(new Error('offline'))
    renderWithProviders(
      <AuthBootstrap>
        <div>app-content</div>
      </AuthBootstrap>,
    )
    expect(await screen.findByText('app-content')).toBeTruthy()
    expect(useAuthStore.getState().isHydrating).toBe(false)
  })

  it('stores the session when refresh succeeds', async () => {
    vi.mocked(refreshSession).mockResolvedValueOnce({
      accessToken: 'tok',
      tokenType: 'Bearer',
      expiresIn: 900,
      principal: {
        subject: 'usr_1',
        roles: ['POLICYHOLDER'],
        displayName: 'Test User',
        accountStatus: 'ACTIVE',
      },
    } as never)
    renderWithProviders(
      <AuthBootstrap>
        <div>app-content</div>
      </AuthBootstrap>,
    )
    expect(await screen.findByText('app-content')).toBeTruthy()
    expect(useAuthStore.getState().accessToken).toBe('tok')
    expect(useAuthStore.getState().principal?.subject).toBe('usr_1')
  })

  it('ignores a session resolving after unmount', async () => {
    let resolveRefresh: ((value: null) => void) | undefined
    vi.mocked(refreshSession).mockImplementationOnce(
      () => new Promise((resolve) => { resolveRefresh = resolve as (v: null) => void }),
    )
    const { unmount } = renderWithProviders(
      <AuthBootstrap>
        <div>app-content</div>
      </AuthBootstrap>,
    )
    unmount()
    resolveRefresh?.(null)
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
})
