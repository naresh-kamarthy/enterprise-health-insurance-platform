import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { createServiceSocket } from './realtime'

/**
 * Hook for subscribing to realtime updates from a service socket.
 *
 * @param socketUrl - The WebSocket URL for the service
 * @param accessToken - JWT access token for authentication
 * @param enabled - Whether the subscription should be active
 * @param subscriptionKey - Pipe-separated list of subscription keys (e.g., "claim:abc|priorAuth:def")
 * @param eventName - The event name to listen for updates
 * @param onConnect - Optional callback when socket connects (for emitting subscribe events)
 * @param invalidateQueries - Query keys to invalidate when updates are received
 */
export function useServiceSocket({
  socketUrl,
  accessToken,
  enabled = true,
  subscriptionKey = '',
  eventName,
  onConnect,
  invalidateQueries = [],
  socketPath,
}: {
  socketUrl: string
  socketPath?: string | undefined
  accessToken: string | null | undefined
  enabled?: boolean
  subscriptionKey?: string
  eventName: string
  onConnect?: (socket: ReturnType<typeof createServiceSocket>) => void
  invalidateQueries?: (string | readonly unknown[])[]
}) {
  const queryClient = useQueryClient()

  // Callers pass inline callbacks/arrays; keep them in refs so the socket
  // is not torn down and reconnected on every render.
  const onConnectRef = useRef(onConnect)
  const invalidateRef = useRef(invalidateQueries)
  useEffect(() => {
    onConnectRef.current = onConnect
    invalidateRef.current = invalidateQueries
  })

  useEffect(() => {
    if (!accessToken || !enabled || subscriptionKey === '') return

    const socket = createServiceSocket(socketUrl, accessToken, socketPath)

    const onUpdate = () => {
      for (const queryKey of invalidateRef.current) {
        void queryClient.invalidateQueries({ queryKey: Array.isArray(queryKey) ? queryKey : [queryKey] })
      }
    }

    socket.on(eventName, onUpdate)

    socket.on('connect', () => {
      onConnectRef.current?.(socket)
    })

    return () => {
      socket.off(eventName, onUpdate)
      socket.disconnect()
    }
  }, [socketUrl, socketPath, accessToken, enabled, subscriptionKey, eventName, queryClient])
}
