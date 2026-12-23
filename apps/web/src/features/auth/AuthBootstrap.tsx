import { useEffect, type ReactNode } from 'react'
import { refreshSession } from './api'
import { useAuthStore } from './authStore'

export function AuthBootstrap({ children }: { children: ReactNode }) {
  const setSession = useAuthStore((state) => state.setSession)
  const clearSession = useAuthStore((state) => state.clearSession)
  const setHydrating = useAuthStore((state) => state.setHydrating)
  const isHydrating = useAuthStore((state) => state.isHydrating)

  useEffect(() => {
    let cancelled = false

    async function bootstrap() {
      setHydrating(true)
      try {
        const session = await refreshSession()
        if (cancelled) return
        if (session) {
          setSession(session)
        } else {
          clearSession()
        }
      } catch {
        if (!cancelled) clearSession()
      }
    }

    void bootstrap()

    return () => {
      cancelled = true
    }
  }, [clearSession, setHydrating, setSession])

  if (isHydrating) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-600">
        Restoring secure session...
      </div>
    )
  }

  return <>{children}</>
}
