import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { createServiceSocket } from './realtime'
import { useServiceSocket } from './useServiceSocket'

const socketHandlers = new Map<string, (...args: unknown[]) => void>()
const socketMock = {
  on: vi.fn((event: string, handler: (...args: unknown[]) => void) => {
    socketHandlers.set(event, handler)
  }),
  off: vi.fn(),
  disconnect: vi.fn(),
  emit: vi.fn(),
}

vi.mock('./realtime', () => ({
  createServiceSocket: vi.fn(() => socketMock),
}))

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
  )
}

afterEach(() => {
  cleanup()
  socketHandlers.clear()
  vi.clearAllMocks()
})

describe('useServiceSocket', () => {
  it('does nothing without a token, when disabled, or with an empty subscription key', () => {
    const createServiceSocketMock = vi.mocked(createServiceSocket)
    renderHook(
      () =>
        useServiceSocket({
          socketUrl: 'http://x',
          accessToken: null,
          eventName: 'update',
        }),
      { wrapper },
    )
    renderHook(
      () =>
        useServiceSocket({
          socketUrl: 'http://x',
          accessToken: 'tok',
          enabled: false,
          subscriptionKey: 'claim:1',
          eventName: 'update',
        }),
      { wrapper },
    )
    renderHook(
      () =>
        useServiceSocket({
          socketUrl: 'http://x',
          accessToken: 'tok',
          subscriptionKey: '',
          eventName: 'update',
        }),
      { wrapper },
    )
    expect(createServiceSocketMock).not.toHaveBeenCalled()
  })

  it('connects, wires events, invalidates queries and cleans up', async () => {
    const invalidateSpy = vi.spyOn(QueryClient.prototype, 'invalidateQueries')
    const onConnect = vi.fn()

    const { unmount } = renderHook(
      () =>
        useServiceSocket({
          socketUrl: 'http://svc',
          accessToken: 'tok',
          subscriptionKey: 'claim:1',
          eventName: 'claim.updated',
          onConnect,
          invalidateQueries: ['claims', ['products', 'list']],
        }),
      { wrapper },
    )

    expect(createServiceSocket).toHaveBeenCalledWith('http://svc', 'tok', undefined)
    expect(socketMock.on).toHaveBeenCalledWith('claim.updated', expect.any(Function))
    expect(socketMock.on).toHaveBeenCalledWith('connect', expect.any(Function))

    socketHandlers.get('connect')?.()
    expect(onConnect).toHaveBeenCalledWith(socketMock)

    socketHandlers.get('claim.updated')?.()
    await waitFor(() => expect(invalidateSpy).toHaveBeenCalled())

    unmount()
    expect(socketMock.off).toHaveBeenCalled()
    expect(socketMock.disconnect).toHaveBeenCalled()
  })
})
