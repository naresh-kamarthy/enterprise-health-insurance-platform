import type {
  CoverageStatus,
  ProductCoverageType,
  QuoteCoveredMember,
  QuotePremiumBreakdown,
  RecordedConsent,
} from '@ehim/contracts'

export type CoverageEventType =
  | 'coverage.enrollment.activated'
  | 'coverage.renewal.completed'
  | 'coverage.renewal.notice.created'
  | 'coverage.policy.cancelled'
  | 'coverage.policy.reinstated'

export type CoverageRecord = {
  id: string
  memberId: string
  userId: string
  agentId: string | null
  quoteId: string
  productId: string
  productName: string | null
  planVersionId: string
  planVersion: number
  coverageType: ProductCoverageType
  members: QuoteCoveredMember[]
  premium: QuotePremiumBreakdown
  status: CoverageStatus
  consents: RecordedConsent[]
  idempotencyKey: string
  coverageStart: Date
  coverageEnd: Date
  previousCoverageId: string | null
  activatedAt: Date | null
  renewalAcceptedAt: Date | null
  cancelledAt: Date | null
  cancellationReason: string | null
  createdAt: Date
}

export type CoverageEventRecord = {
  id: string
  type: CoverageEventType
  coverageId: string
  memberId: string
  productId: string
  agentId?: string | null
  daysBeforeRenewal?: number
  totalPremiumPaise?: number
  occurredAt: Date
}

export type RenewalNoticeRecord = {
  id: string
  userId: string
  coverageId: string
  message: string
  renewalDate: Date
  daysBeforeRenewal: 30 | 7 | 1
  createdAt: Date
  readAt: Date | null
}

export type CreateRenewalNoticeInput = Omit<RenewalNoticeRecord, 'id' | 'readAt'>

export type CreateCoverageInput = {
  memberId: string
  userId: string
  agentId?: string | null
  quoteId: string
  productId: string
  productName?: string | null
  planVersionId: string
  planVersion: number
  coverageType: ProductCoverageType
  members: QuoteCoveredMember[]
  premium: QuotePremiumBreakdown
  consents: RecordedConsent[]
  idempotencyKey: string
  coverageStart: Date
  coverageEnd: Date
  previousCoverageId: string | null
  renewalAcceptedAt?: Date | null
}
