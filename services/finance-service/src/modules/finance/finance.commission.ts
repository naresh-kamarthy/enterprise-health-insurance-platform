import type { PlatformEventEnvelope } from '@ehim/contracts'
import type { CommissionRuleRecord } from './finance.types.ts'

type CommissionBasis = {
  sourceType:
    | 'COVERAGE_ENROLLMENT'
    | 'CLAIM'
    | 'PRIOR_AUTHORIZATION'
    | 'PAYMENT'
  basisAmountPaise: number
}

function payloadNumber(payload: Record<string, unknown>, key: string) {
  const value = payload[key]
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : undefined
}

// Event types that can accrue commission. Cancellation, notice, document,
// investigation, payment-initiation, and agent events never produce
// commission — rules for them are rejected at creation time.
export const COMMISSIONABLE_EVENT_TYPES = new Set([
  'coverage.enrollment.activated',
  'coverage.renewal.completed',
  'coverage.policy.reinstated',
  'claims.prior_authorization.submitted',
  'claims.prior_authorization.decided',
  'claims.claim.received',
  'claims.claim.decided',
  'payments.payment.state_changed',
])

// Coverage events that represent premium-bearing moments. Cancellation and
// renewal-notice events must never accrue commission.
const COMMISSIONABLE_COVERAGE_EVENTS = new Set([
  'coverage.enrollment.activated',
  'coverage.renewal.completed',
  'coverage.policy.reinstated',
])

// Deterministic basis selection per event family.
export function commissionBasisFor(
  envelope: PlatformEventEnvelope,
): CommissionBasis | undefined {
  const payload = envelope.payload
  const type = envelope.type

  if (COMMISSIONABLE_COVERAGE_EVENTS.has(type)) {
    const basis = payloadNumber(payload, 'totalPremiumPaise')
    if (!basis || !envelope.aggregateId) return undefined
    return { sourceType: 'COVERAGE_ENROLLMENT', basisAmountPaise: basis }
  }

  if (type === 'claims.prior_authorization.submitted' || type === 'claims.prior_authorization.decided') {
    const basis =
      payloadNumber(payload, 'approvedAmountPaise') ?? payloadNumber(payload, 'requestedAmountPaise')
    const sourceId = payload.priorAuthorizationId
    if (!basis || typeof sourceId !== 'string') return undefined
    return { sourceType: 'PRIOR_AUTHORIZATION', basisAmountPaise: basis }
  }

  if (type === 'claims.claim.received' || type === 'claims.claim.decided') {
    const basis =
      payloadNumber(payload, 'payableAmountPaise') ??
      payloadNumber(payload, 'approvedAmountPaise') ??
      payloadNumber(payload, 'claimedAmountPaise')
    const sourceId = payload.claimId
    if (!basis || typeof sourceId !== 'string') return undefined
    return { sourceType: 'CLAIM', basisAmountPaise: basis }
  }

  if (type === 'payments.payment.state_changed' && payload.status === 'SUCCEEDED') {
    const basis = payloadNumber(payload, 'amountPaise')
    const sourceId = payload.paymentId
    if (!basis || typeof sourceId !== 'string') return undefined
    return { sourceType: 'PAYMENT', basisAmountPaise: basis }
  }

  return undefined
}

export function commissionSourceId(envelope: PlatformEventEnvelope): string | undefined {
  const payload = envelope.payload
  if (typeof payload.paymentId === 'string') return payload.paymentId
  if (typeof payload.claimId === 'string') return payload.claimId
  if (typeof payload.priorAuthorizationId === 'string') return payload.priorAuthorizationId
  if (typeof payload.coverageId === 'string') return payload.coverageId
  return envelope.aggregateId ?? undefined
}

export function ruleMatchesEnvelope(
  rule: CommissionRuleRecord,
  envelope: PlatformEventEnvelope,
): boolean {
  if (rule.eventType !== envelope.type) return false
  const payload = envelope.payload
  if (rule.productId && payload.productId !== rule.productId) return false
  return true
}

export function commissionAmountPaise(basisAmountPaise: number, rateBps: number) {
  return Math.round((basisAmountPaise * rateBps) / 10_000)
}
