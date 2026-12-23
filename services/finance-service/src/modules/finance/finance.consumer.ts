import type { PlatformEventEnvelope } from '@ehim/contracts'
import type { FinanceRepository } from './finance.repository.ts'
import {
  commissionAmountPaise,
  commissionBasisFor,
  commissionSourceId,
  ruleMatchesEnvelope,
} from './finance.commission.ts'
import type {
  ClaimFact,
  CoverageFact,
  PaymentFact,
} from './finance.types.ts'

function occurredAt(envelope: PlatformEventEnvelope) {
  return new Date(envelope.occurredAt)
}

function materializeCoverageFact(
  envelope: PlatformEventEnvelope,
): CoverageFact | undefined {
  const payload = envelope.payload
  if (
    (envelope.type !== 'coverage.enrollment.activated' &&
      envelope.type !== 'coverage.renewal.completed') ||
    typeof payload.coverageId !== 'string' ||
    typeof payload.memberId !== 'string' ||
    typeof payload.productId !== 'string'
  ) {
    return undefined
  }
  const at = occurredAt(envelope)
  return {
    coverageId: payload.coverageId,
    memberId: payload.memberId,
    productId: payload.productId,
    agentId: typeof payload.agentId === 'string' ? payload.agentId : null,
    lastEventType: envelope.type,
    firstOccurredAt: at,
    lastOccurredAt: at,
  }
}

function materializeClaimFact(
  envelope: PlatformEventEnvelope,
): ClaimFact | undefined {
  const payload = envelope.payload
  const isPa =
    envelope.type === 'claims.prior_authorization.submitted' ||
    envelope.type === 'claims.prior_authorization.decided'
  const isClaim =
    envelope.type === 'claims.claim.received' || envelope.type === 'claims.claim.decided'
  if (!isPa && !isClaim) return undefined
  if (typeof payload.memberId !== 'string' || typeof payload.coverageId !== 'string') {
    return undefined
  }
  const aggregateId = isPa
    ? payload.priorAuthorizationId
    : payload.claimId
  if (typeof aggregateId !== 'string') return undefined
  const amount = (key: string) => {
    const value = payload[key]
    return typeof value === 'number' && Number.isInteger(value) ? value : null
  }
  const at = occurredAt(envelope)
  return {
    aggregateId,
    kind: isPa ? 'PRIOR_AUTHORIZATION' : 'CLAIM',
    memberId: payload.memberId,
    coverageId: payload.coverageId,
    reference: typeof payload.reference === 'string' ? payload.reference : null,
    status: typeof payload.status === 'string' ? payload.status : null,
    requestedAmountPaise: amount('requestedAmountPaise'),
    claimedAmountPaise: amount('claimedAmountPaise'),
    approvedAmountPaise: amount('approvedAmountPaise'),
    payableAmountPaise: amount('payableAmountPaise'),
    firstOccurredAt: at,
    lastOccurredAt: at,
  }
}

const PAYMENT_STATUSES = ['PENDING', 'SUCCEEDED', 'FAILED', 'CANCELLED', 'REFUNDED'] as const

function materializePaymentFact(
  envelope: PlatformEventEnvelope,
): PaymentFact | undefined {
  const payload = envelope.payload
  if (
    (envelope.type !== 'payments.payment.initiated' &&
      envelope.type !== 'payments.payment.state_changed') ||
    typeof payload.paymentId !== 'string' ||
    typeof payload.memberId !== 'string' ||
    typeof payload.coverageId !== 'string' ||
    typeof payload.amountPaise !== 'number' ||
    typeof payload.status !== 'string' ||
    !PAYMENT_STATUSES.includes(payload.status as (typeof PAYMENT_STATUSES)[number]) ||
    typeof payload.provider !== 'string'
  ) {
    return undefined
  }
  const at = occurredAt(envelope)
  return {
    paymentId: payload.paymentId,
    reference: typeof payload.reference === 'string' ? payload.reference : null,
    memberId: payload.memberId,
    coverageId: payload.coverageId,
    productId: typeof payload.productId === 'string' ? payload.productId : null,
    agentId: typeof payload.agentId === 'string' ? payload.agentId : null,
    kind: 'PREMIUM',
    amountPaise: payload.amountPaise,
    currency: 'INR',
    status: payload.status as PaymentFact['status'],
    provider: payload.provider,
    providerPaymentId:
      typeof payload.providerPaymentId === 'string' ? payload.providerPaymentId : null,
    failureReason:
      typeof payload.failureReason === 'string' ? payload.failureReason : null,
    lastEventType: envelope.type,
    firstOccurredAt: at,
    lastOccurredAt: at,
  }
}

// Applies one validated platform event to the finance read model and accrues
// any matching ACTIVE commission rules. Idempotent: facts upsert by aggregate
// and ledger entries dedupe on (ruleId, sourceType, sourceId).
export async function applyPlatformEvent(
  repository: FinanceRepository,
  envelope: PlatformEventEnvelope,
) {
  const coverageFact = materializeCoverageFact(envelope)
  if (coverageFact) await repository.upsertCoverageFact(coverageFact)

  const claimFact = materializeClaimFact(envelope)
  if (claimFact) await repository.upsertClaimFact(claimFact)

  const paymentFact = materializePaymentFact(envelope)
  if (paymentFact) await repository.upsertPaymentFact(paymentFact)

  const basis = commissionBasisFor(envelope)
  const sourceId = commissionSourceId(envelope)
  if (!basis || !sourceId) return

  const at = occurredAt(envelope)
  const rules = await repository.listActiveCommissionRules(envelope.type, at)
  for (const rule of rules) {
    if (!ruleMatchesEnvelope(rule, envelope)) continue
    const amountPaise = commissionAmountPaise(basis.basisAmountPaise, rule.rateBps)
    if (amountPaise <= 0) continue
    await repository.insertCommissionLedgerEntry({
      ruleId: rule.id,
      ruleCode: rule.code,
      ruleVersion: rule.version,
      eventType: envelope.type,
      sourceType: basis.sourceType,
      sourceId,
      basisAmountPaise: basis.basisAmountPaise,
      rateBps: rule.rateBps,
      amountPaise,
      currency: 'INR',
      memberId: envelope.memberId,
      agentId:
        typeof envelope.payload.agentId === 'string'
          ? envelope.payload.agentId
          : null,
      occurredAt: at,
    })
  }
}
