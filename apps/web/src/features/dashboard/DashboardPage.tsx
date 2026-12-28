import { useAuthStore } from '../auth/authStore'
import { hasAnyRole } from '@/app/shell/navigation'
import { CLAIMS_REALTIME_URL, CLAIMS_SOCKET_PATH } from '../claims/realtime'
import { MEMBER_REALTIME_URL, MEMBER_SOCKET_PATH } from '../members/realtime'
import { useServiceSocket } from '@/shared/lib/useServiceSocket'
import { useDashboardData } from './dashboardData'
import { OperationsDashboard } from './OperationsDashboard'
import { PolicyholderDashboard } from './PolicyholderDashboard'
import { ProviderStaffDashboard } from './ProviderStaffDashboard'
import { AgentDashboard } from './AgentDashboard'
import { UnderwriterDashboard } from './UnderwriterDashboard'
import { ClaimsAnalystDashboard } from './ClaimsAnalystDashboard'
import { PlatformAdminDashboard } from './PlatformAdminDashboard'

/**
 * Dashboard entry point — each persona gets its own composition:
 * policyholders see the member self-service dashboard, staff roles see the
 * operations dashboard scoped to their permissions.
 */
export function DashboardPage() {
  const accessToken = useAuthStore((state) => state.accessToken)
  const principal = useAuthStore((state) => state.principal)
  const isProviderStaff = hasAnyRole(principal, ['PROVIDER_STAFF'])
  const isAgent = hasAnyRole(principal, ['AGENT']) && !hasAnyRole(principal, ['PLATFORM_ADMIN'])
  const isUnderwriter =
    hasAnyRole(principal, ['UNDERWRITER']) && !hasAnyRole(principal, ['PLATFORM_ADMIN'])
  const isClaimsAnalyst =
    hasAnyRole(principal, ['CLAIMS_ANALYST']) && !hasAnyRole(principal, ['PLATFORM_ADMIN'])
  const isPlatformAdmin = hasAnyRole(principal, ['PLATFORM_ADMIN'])
  const d = useDashboardData()

  // --- Realtime: claims socket pushes intake updates for every visible record ---
  const intakeSubscriptionKey = [
    ...(d.paData ?? []).map((pa) => `priorAuthorization:${pa.id}`),
    ...(d.claimsData ?? []).map((claim) => `claim:${claim.id}`),
  ]
    .sort()
    .join('|')

  useServiceSocket({
    socketUrl: CLAIMS_REALTIME_URL,
    socketPath: CLAIMS_SOCKET_PATH,
    accessToken,
    enabled: d.canIntake && intakeSubscriptionKey !== '',
    subscriptionKey: intakeSubscriptionKey,
    eventName: 'intake.update',
    onConnect: (socket) => {
      for (const entry of intakeSubscriptionKey.split('|')) {
        const [kind, id] = entry.split(':', 2)
        if (kind && id) socket.emit('subscribe', { kind, id })
      }
    },
    invalidateQueries: [['claims'], ['prior-authorizations']],
  })

  // --- Realtime: member event stream refreshes self-service widgets ---
  useServiceSocket({
    socketUrl: MEMBER_REALTIME_URL,
    socketPath: MEMBER_SOCKET_PATH,
    accessToken,
    enabled: d.isSelf,
    eventName: 'member.event',
    invalidateQueries: [['members', 'me', 'events'], ['coverages'], ['coverage'], ['renewal-notices']],
  })

  if (d.isSelf) {
    return <PolicyholderDashboard d={d} />
  }
  if (isProviderStaff) {
    return <ProviderStaffDashboard d={d} />
  }
  if (isAgent) {
    return <AgentDashboard d={d} />
  }
  if (isUnderwriter) {
    return <UnderwriterDashboard d={d} />
  }
  if (isClaimsAnalyst) {
    return <ClaimsAnalystDashboard d={d} />
  }
  if (isPlatformAdmin) {
    return <PlatformAdminDashboard d={d} />
  }

  return <OperationsDashboard d={d} />
}
