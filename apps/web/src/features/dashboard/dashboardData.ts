import { useQuery } from '@tanstack/react-query'
import { useMemo, type ReactNode } from 'react'
import {
  CLAIM_INTAKE_ROLES,
  FINANCE_ROLES,
  hasAnyRole,
  INVESTIGATION_VIEW_ROLES,
  MEMBER_DIRECTORY_ROLES,
  PRODUCT_BROWSE_ROLES,
  PRODUCT_MANAGE_ROLES,
  PROVIDER_MANAGE_ROLES,
  QUOTE_ROLES,
  SELF_COVERAGE_ROLES,
  STAFF_COVERAGE_ROLES,
  UNDERWRITING_ROLES,
  AGENT_ROLES,
} from '@/app/shell/navigation'
import { useAuthStore } from '../auth/authStore'
import {
  fetchDueRenewals,
  fetchMyCoverages,
  fetchMyEligibility,
  fetchRenewalNotices,
} from '../coverage/api'
import { fetchMyClaims, fetchMyPriorAuthorizations } from '../claims/api'
import { listUnderwritingCases } from '../underwriting/api'
import { listInvestigations } from '../investigations/api'
import { listCommissions } from '../finance/api'
import { listPayments } from '../payments/api'
import { fetchMyProfile, fetchQuotes } from '../quotes/api'
import { listAgents } from '../agents/api'
import { fetchProducts } from '../products/api'
import { fetchProviders } from '../providers/api'
import { fetchMemberDirectory } from '../members/api'
import { bucketDatesByMonth, countByStatus } from './dashboardChartUtils'

export const LIVE_REFETCH_MS = 20_000

const OPEN_PA_STATUSES = ['SUBMITTED', 'UNDER_REVIEW'] as const
const OPEN_CLAIM_STATUSES = ['RECEIVED', 'UNDER_REVIEW'] as const
const OPEN_UW_STATUSES = ['PENDING', 'UNDER_REVIEW'] as const
const OPEN_INVESTIGATION_STATUSES = ['OPEN', 'IN_PROGRESS', 'FINDINGS_RECORDED'] as const

export interface KpiItem {
  label: string
  value: ReactNode
  hint?: string
  icon: ReactNode
  tone: 'primary' | 'success' | 'warning' | 'info' | 'error' | 'neutral'
  path: string
}

export interface AttentionItem {
  id: string
  title: string
  detail: string
  status: string
  path: string
}

/**
 * Runs every role-scoped dashboard query (self-service, claims intake, and
 * staff operations) and derives the shared lookups/labels the KPI strip,
 * attention queue, and analytics cards all consume.
 */
export function useDashboardData() {
  const principal = useAuthStore((state) => state.principal)

  const isSelf = hasAnyRole(principal, SELF_COVERAGE_ROLES)
  const canIntake = hasAnyRole(principal, CLAIM_INTAKE_ROLES)
  const canUnderwrite = hasAnyRole(principal, UNDERWRITING_ROLES)
  const canInvestigate = hasAnyRole(principal, INVESTIGATION_VIEW_ROLES)
  const canFinance = hasAnyRole(principal, FINANCE_ROLES)
  const canQuote = hasAnyRole(principal, QUOTE_ROLES)
  const canManageProducts = hasAnyRole(principal, PRODUCT_MANAGE_ROLES)
  const canViewAgents = hasAnyRole(principal, AGENT_ROLES)
  const canAdministerAgents = hasAnyRole(principal, ['PLATFORM_ADMIN'])
  const canManageProviders = hasAnyRole(principal, PROVIDER_MANAGE_ROLES)
  const canCoverageOps = hasAnyRole(principal, STAFF_COVERAGE_ROLES)
  const canLookupMembers = hasAnyRole(principal, MEMBER_DIRECTORY_ROLES)
  const canBrowseProducts = hasAnyRole(principal, PRODUCT_BROWSE_ROLES)

  // --- Self-service queries ---
  const coveragesQuery = useQuery({
    queryKey: ['coverages', 'mine'],
    queryFn: fetchMyCoverages,
    enabled: isSelf,
    refetchInterval: LIVE_REFETCH_MS,
  })
  const eligibilityQuery = useQuery({
    queryKey: ['coverage', 'eligibility'],
    queryFn: () => fetchMyEligibility(),
    enabled: isSelf,
    refetchInterval: LIVE_REFETCH_MS,
  })
  const noticesQuery = useQuery({
    queryKey: ['renewal-notices', 'unread-count'],
    queryFn: () => fetchRenewalNotices(true),
    enabled: isSelf,
    refetchInterval: LIVE_REFETCH_MS,
  })
  const paymentsQuery = useQuery({
    queryKey: ['payments', 'pending'],
    queryFn: () => listPayments({ status: 'PENDING', limit: 100 }),
    enabled: isSelf,
    refetchInterval: LIVE_REFETCH_MS,
  })

  // --- Claims intake queries (self + staff scoped server-side) ---
  const claimsQuery = useQuery({
    queryKey: ['claims'],
    queryFn: fetchMyClaims,
    enabled: canIntake,
    refetchInterval: LIVE_REFETCH_MS,
  })
  const paQuery = useQuery({
    queryKey: ['prior-authorizations'],
    queryFn: fetchMyPriorAuthorizations,
    enabled: canIntake,
    refetchInterval: LIVE_REFETCH_MS,
  })

  // --- Staff operations queries ---
  const dueRenewalsQuery = useQuery({
    queryKey: ['coverage', 'due-renewals', 30],
    queryFn: () => fetchDueRenewals(30),
    enabled: canCoverageOps,
    refetchInterval: LIVE_REFETCH_MS,
  })
  const uwCasesQuery = useQuery({
    queryKey: ['underwriting', 'cases'],
    queryFn: () => listUnderwritingCases({ limit: 50 }),
    enabled: canUnderwrite,
    refetchInterval: LIVE_REFETCH_MS,
  })
  const investigationsQuery = useQuery({
    queryKey: ['investigations', 'all'],
    queryFn: () => listInvestigations({ limit: 50 }),
    enabled: canInvestigate,
    refetchInterval: LIVE_REFETCH_MS,
  })
  const commissionsQuery = useQuery({
    queryKey: ['finance', 'commissions', 'ACCRUED'],
    queryFn: () => listCommissions({ status: 'ACCRUED', limit: 100 }),
    enabled: canFinance,
    refetchInterval: LIVE_REFETCH_MS,
  })
  const quotesQuery = useQuery({
    queryKey: ['quotes'],
    queryFn: fetchQuotes,
    enabled: canQuote,
    refetchInterval: LIVE_REFETCH_MS,
  })
  const agentsQuery = useQuery({
    queryKey: ['agents', 'all'],
    queryFn: () => listAgents({ limit: 100 }),
    enabled: canViewAgents,
    refetchInterval: LIVE_REFETCH_MS,
  })
  const productsQuery = useQuery({
    queryKey: ['products', 'catalogue'],
    queryFn: () => fetchProducts('ALL'),
    enabled: canBrowseProducts,
    refetchInterval: LIVE_REFETCH_MS,
  })
  const allProvidersQuery = useQuery({
    queryKey: ['providers', 'all'],
    queryFn: () => fetchProviders('ALL'),
    enabled: canManageProviders,
    refetchInterval: LIVE_REFETCH_MS,
  })

  // --- Derived domain state ---
  const coverages = coveragesQuery.data ?? []
  const activeCoverages = coverages.filter((c) => c.status === 'ACTIVE')
  const unreadNotices = noticesQuery.data ?? []
  const pendingPayments = paymentsQuery.data ?? []
  const claims = claimsQuery.data ?? []
  const priorAuths = paQuery.data ?? []
  const openClaims = claims.filter((c) =>
    (OPEN_CLAIM_STATUSES as readonly string[]).includes(c.status),
  )
  const flaggedClaims = openClaims.filter((c) =>
    c.signals.some((signal) => signal.status === 'OPEN'),
  )
  const openPriorAuths = priorAuths.filter((pa) =>
    (OPEN_PA_STATUSES as readonly string[]).includes(pa.status),
  )
  const dueRenewals = dueRenewalsQuery.data ?? []
  const openUwCases = (uwCasesQuery.data ?? []).filter((c) =>
    (OPEN_UW_STATUSES as readonly string[]).includes(c.status),
  )
  const openInvestigations = (investigationsQuery.data ?? []).filter((i) =>
    (OPEN_INVESTIGATION_STATUSES as readonly string[]).includes(i.status),
  )
  const accruedCommissions = commissionsQuery.data?.entries ?? []
  const openQuotes = (quotesQuery.data ?? []).filter((q) => q.status === 'QUOTED')
  const allAgents = agentsQuery.data ?? []
  const pendingAgents = allAgents.filter((a) => a.status === 'PENDING')
  const draftProducts = (productsQuery.data ?? []).filter((p) => p.status === 'DRAFT')
  const allProviders = allProvidersQuery.data ?? []
  const pendingProviders = allProviders.filter((p) => p.status === 'PENDING')
  const eligible = eligibilityQuery.data?.eligible === true

  // --- Name resolution for work-queue items ---
  const attentionMemberIds = useMemo(() => {
    const ids = new Set<string>()
    for (const pa of paQuery.data ?? []) ids.add(pa.memberId)
    for (const claim of claimsQuery.data ?? []) ids.add(claim.memberId)
    for (const uwCase of uwCasesQuery.data ?? []) {
      if (uwCase.memberId) ids.add(uwCase.memberId)
    }
    for (const investigation of investigationsQuery.data ?? []) {
      if (investigation.memberId) ids.add(investigation.memberId)
    }
    for (const coverage of dueRenewalsQuery.data ?? []) ids.add(coverage.memberId)
    return [...ids].sort()
  }, [paQuery.data, claimsQuery.data, uwCasesQuery.data, investigationsQuery.data, dueRenewalsQuery.data])

  const memberDirectoryQuery = useQuery({
    queryKey: ['members', 'directory', attentionMemberIds],
    queryFn: () => fetchMemberDirectory(attentionMemberIds),
    enabled: !isSelf && canLookupMembers && attentionMemberIds.length > 0,
    staleTime: LIVE_REFETCH_MS,
  })
  const selfProfileQuery = useQuery({
    queryKey: ['members', 'me'],
    queryFn: fetchMyProfile,
    enabled: isSelf,
    staleTime: LIVE_REFETCH_MS,
  })

  const memberNameById = useMemo(
    () => new Map((memberDirectoryQuery.data ?? []).map((member) => [member.id, member.fullName])),
    [memberDirectoryQuery.data],
  )
  const productById = useMemo(
    () => new Map((productsQuery.data ?? []).map((product) => [product.id, product])),
    [productsQuery.data],
  )
  const memberLabel = (memberId: string) => {
    const directoryName = memberNameById.get(memberId)
    if (directoryName) return directoryName
    const selfProfile = selfProfileQuery.data
    if (selfProfile && selfProfile.id === memberId) return selfProfile.fullName
    return memberId
  }
  const memberText = (memberId: string) =>
    isSelf ? memberLabel(memberId) : `Member ${memberLabel(memberId)}`
  const productLabel = (productId: string) => {
    const product = productById.get(productId)
    return product ? `${product.name} (${product.code})` : productId
  }

  // --- Chart data ---
  const claimsStatusSlices = useMemo(
    () => countByStatus(claimsQuery.data ?? []),
    [claimsQuery.data],
  )
  const paStatusSlices = useMemo(
    () => countByStatus(paQuery.data ?? []),
    [paQuery.data],
  )
  const investigationStatusSlices = useMemo(
    () => countByStatus(investigationsQuery.data ?? []),
    [investigationsQuery.data],
  )
  const agentStatusSlices = useMemo(
    () => countByStatus(agentsQuery.data ?? []),
    [agentsQuery.data],
  )
  const productStatusSlices = useMemo(
    () => countByStatus(productsQuery.data ?? []),
    [productsQuery.data],
  )
  const providerStatusSlices = useMemo(
    () => countByStatus(allProvidersQuery.data ?? []),
    [allProvidersQuery.data],
  )
  const renewalBuckets = useMemo(
    () =>
      bucketDatesByMonth(
        (dueRenewalsQuery.data ?? []).map((c) => c.coverageEnd),
        0,
        3,
      ).map((bucket) => ({ name: bucket.label, value: bucket.value, color: '#f59e0b' })),
    [dueRenewalsQuery.data],
  )

  return {
    // role flags
    isSelf,
    canIntake,
    canUnderwrite,
    canInvestigate,
    canFinance,
    canQuote,
    canManageProducts,
    canViewAgents,
    canAdministerAgents,
    canManageProviders,
    canCoverageOps,
    canBrowseProducts,
    // pending flags for KPI hints
    coveragesPending: coveragesQuery.isPending,
    noticesPending: noticesQuery.isPending,
    claimsPending: claimsQuery.isPending,
    paPending: paQuery.isPending,
    eligibilityPending: eligibilityQuery.isPending,
    paymentsPending: paymentsQuery.isPending,
    investigationsPending: investigationsQuery.isPending,
    uwPending: uwCasesQuery.isPending,
    renewalsPending: dueRenewalsQuery.isPending,
    commissionsPending: commissionsQuery.isPending,
    quotesPending: quotesQuery.isPending,
    agentsPending: agentsQuery.isPending,
    productsPending: productsQuery.isPending,
    providersPending: allProvidersQuery.isPending,
    // derived collections
    coverages,
    activeCoverages,
    unreadNotices,
    pendingPayments,
    claims,
    priorAuths,
    openClaims,
    flaggedClaims,
    openPriorAuths,
    dueRenewals,
    openUwCases,
    openInvestigations,
    accruedCommissions,
    openQuotes,
    quotesData: quotesQuery.data,
    productsData: productsQuery.data,
    pendingAgents,
    draftProducts,
    pendingProviders,
    eligible,
    // labels
    memberLabel,
    memberText,
    productLabel,
    // chart inputs
    claimsStatusSlices,
    paStatusSlices,
    investigationStatusSlices,
    agentStatusSlices,
    productStatusSlices,
    providerStatusSlices,
    renewalBuckets,
    // raw arrays for realtime subscription keys
    paData: paQuery.data,
    claimsData: claimsQuery.data,
  }
}

export type DashboardData = ReturnType<typeof useDashboardData>
