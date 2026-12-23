import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { shortId, useMemberNameById, useUserNameById } from './agentHooks'

vi.mock('../auth/api', () => ({
  fetchUserDirectory: vi.fn(),
}))
vi.mock('../members/api', () => ({
  fetchMemberDirectory: vi.fn(),
}))

import { fetchUserDirectory } from '../auth/api'
import { fetchMemberDirectory } from '../members/api'

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      {children}
    </QueryClientProvider>
  )
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('shortId', () => {
  it('truncates ids longer than 14 chars', () => {
    expect(shortId('short')).toBe('short')
    expect(shortId('123456789012345')).toBe('1234567890…')
    expect(shortId('12345678901234')).toBe('12345678901234')
  })
})

describe('useUserNameById', () => {
  it('maps user ids to display names when enabled', async () => {
    vi.mocked(fetchUserDirectory).mockResolvedValue([
      { id: 'usr_1', displayName: 'Alice' },
    ] as never)
    const { result } = renderHook(() => useUserNameById(true), { wrapper })
    await waitFor(() => expect(result.current.get('usr_1')).toBe('Alice'))
    expect(fetchUserDirectory).toHaveBeenCalled()
  })

  it('does not fetch when disabled', () => {
    renderHook(() => useUserNameById(false), { wrapper })
    expect(fetchUserDirectory).not.toHaveBeenCalled()
  })
})

describe('useMemberNameById', () => {
  it('maps member ids to full names and skips empty id lists', async () => {
    vi.mocked(fetchMemberDirectory).mockResolvedValue([
      { id: 'mbr_1', fullName: 'Member One' },
    ] as never)
    const { result } = renderHook(() => useMemberNameById(['mbr_1']), { wrapper })
    await waitFor(() => expect(result.current.get('mbr_1')).toBe('Member One'))

    renderHook(() => useMemberNameById([]), { wrapper })
    expect(fetchMemberDirectory).toHaveBeenCalledTimes(1)
  })
})
