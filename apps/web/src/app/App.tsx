import { Suspense } from 'react'
import { AuthBootstrap } from '@/features/auth/AuthBootstrap'
import { AppRoutes, RouteLoadingFallback } from './routes'

export default function App() {
  return (
    <AuthBootstrap>
      <Suspense fallback={<RouteLoadingFallback />}>
        <AppRoutes />
      </Suspense>
    </AuthBootstrap>
  )
}
