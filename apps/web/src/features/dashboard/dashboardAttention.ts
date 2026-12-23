import type { Principal } from '@ehim/contracts'
import { getNavItemsForPrincipal } from '@/app/shell/navigation'
import { formatDateIN, formatINRFromPaise } from '@/shared/lib/format'
import { attentionRank } from './dashboardUtils'
import type { AttentionItem, DashboardData } from './dashboardData'

/** Unified work queue — the page filters by nav access and sorts by urgency. */
function buildAttentionItems(d: DashboardData): AttentionItem[] {
  const items: AttentionItem[] = []

  if (d.isSelf && d.unreadNotices.length > 0) {
    items.push({
      id: 'renewal-notices',
      title: `${d.unreadNotices.length} unread renewal notice${d.unreadNotices.length === 1 ? '' : 's'}`,
      detail: 'Policies approaching expiry — review and renew to avoid a coverage gap.',
      status: 'PENDING',
      path: '/coverage',
    })
  }

  if (d.isSelf && d.pendingPayments.length > 0) {
    items.push({
      id: 'payments-pending',
      title: `${d.pendingPayments.length} pending payment${d.pendingPayments.length === 1 ? '' : 's'}`,
      detail: 'Premium payments awaiting provider confirmation.',
      status: 'PENDING',
      path: '/payments',
    })
  }

  for (const pa of d.openPriorAuths.slice(0, 3)) {
    items.push({
      id: `pa-${pa.id}`,
      title: `${pa.reference} · ${pa.procedureCode}`,
      detail: `${d.memberText(pa.memberId)}${pa.productId ? ` · ${d.productLabel(pa.productId)}` : ''} · service ${formatDateIN(pa.serviceDate)}${
        pa.requestedAmountPaise ? ` · ${formatINRFromPaise(pa.requestedAmountPaise)}` : ''
      }`,
      status: pa.status,
      path: '/claims',
    })
  }
  for (const claim of d.openClaims.slice(0, 3)) {
    items.push({
      id: `claim-${claim.id}`,
      title: `${claim.reference} · ${formatINRFromPaise(claim.claimedAmountPaise)}`,
      detail: `${d.memberText(claim.memberId)}${claim.productId ? ` · ${d.productLabel(claim.productId)}` : ''} · service from ${formatDateIN(claim.serviceDateFrom)}${
        claim.signals.some((s) => s.status === 'OPEN') ? ' · fraud signal open' : ''
      }`,
      status: claim.status,
      path: '/claims',
    })
  }
  for (const uwCase of d.openUwCases.slice(0, 3)) {
    items.push({
      id: `uw-${uwCase.id}`,
      title: `UW case · ${uwCase.productName ?? d.productLabel(uwCase.productId)}`,
      detail: `${d.memberText(uwCase.memberId)} · premium ${formatINRFromPaise(uwCase.totalPremiumPaise)}`,
      status: uwCase.status,
      path: '/underwriting',
    })
  }
  for (const investigation of d.openInvestigations.slice(0, 3)) {
    items.push({
      id: `inv-${investigation.id}`,
      title: `Investigation ${investigation.reference}`,
      detail: `${investigation.subjectType} · member ${d.memberLabel(investigation.memberId)} · ${investigation.findings.length} findings`,
      status: investigation.status,
      path: '/investigations',
    })
  }
  for (const coverage of d.dueRenewals.slice(0, 3)) {
    items.push({
      id: `renewal-${coverage.id}`,
      title: `Renewal due · ${coverage.productName ?? d.productLabel(coverage.productId)}`,
      detail: `${d.memberText(coverage.memberId)} · cover ends ${formatDateIN(coverage.coverageEnd)}`,
      status: 'PENDING',
      path: '/coverage',
    })
  }
  if (d.canFinance && d.accruedCommissions.length > 0) {
    items.push({
      id: 'commissions-accrued',
      title: `${d.accruedCommissions.length} accrued commission${d.accruedCommissions.length === 1 ? '' : 's'}`,
      detail: 'Ledger entries waiting to be settled to agents.',
      status: 'ACCRUED',
      path: '/finance',
    })
  }
  if (d.openQuotes.length > 0) {
    items.push({
      id: 'open-quotes',
      title: `${d.openQuotes.length} open quote${d.openQuotes.length === 1 ? '' : 's'}`,
      detail: 'Generated premiums awaiting member acceptance before expiry.',
      status: 'QUOTED',
      path: '/quotes',
    })
  }
  for (const agent of d.pendingAgents.slice(0, 3)) {
    items.push({
      id: `agent-${agent.id}`,
      title: `Agent ${agent.fullName}`,
      detail: `License ${agent.licenseNumber}${agent.licenseExpiry ? ` · expires ${formatDateIN(agent.licenseExpiry)}` : ''}`,
      status: 'PENDING',
      path: '/agents',
    })
  }
  if (d.draftProducts.length > 0) {
    items.push({
      id: 'draft-products',
      title: `${d.draftProducts.length} draft product${d.draftProducts.length === 1 ? '' : 's'}`,
      detail: 'Plan versions not yet published to the catalogue.',
      status: 'DRAFT',
      path: '/products',
    })
  }
  for (const provider of d.pendingProviders.slice(0, 3)) {
    items.push({
      id: `provider-${provider.id}`,
      title: `Provider ${provider.name}`,
      detail: `${provider.type} · awaiting approval`,
      status: 'PENDING',
      path: '/providers',
    })
  }

  return items
}

/**
 * Role-scoped attention queue: drops items whose destination the principal
 * cannot navigate to, then sorts urgent statuses to the top.
 */
export function selectAttentionItems(
  d: DashboardData,
  principal: Principal | null,
): AttentionItem[] {
  const allowedPaths = new Set(
    getNavItemsForPrincipal(principal).map((item) => item.path),
  )
  const items = buildAttentionItems(d).filter((item) => allowedPaths.has(item.path))
  items.sort((a, b) => attentionRank(a.status) - attentionRank(b.status))
  return items
}
