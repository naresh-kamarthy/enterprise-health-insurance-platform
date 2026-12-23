import type {
  CommissionRuleStatus,
  FinanceReportFormat,
  FinanceReportGroupBy,
  FinanceReportType,
} from '@ehim/contracts'

export type CommissionRuleRecord = {
  id: string
  code: string
  version: number
  status: CommissionRuleStatus
  eventType: string
  productId: string | null
  rateBps: number
  currency: 'INR'
  effectiveFrom: Date
  effectiveTo: Date | null
  note: string | null
  createdBy: string
  createdAt: Date
  activatedAt: Date | null
  retiredAt: Date | null
}

export type CreateCommissionRuleInput = {
  code: string
  eventType: string
  productId: string | null
  rateBps: number
  effectiveFrom: Date
  effectiveTo: Date | null
  note: string | null
  createdBy: string
}

export type CommissionLedgerRecord = {
  id: string
  ruleId: string
  ruleCode: string
  ruleVersion: number
  eventType: string
  sourceType:
    | 'COVERAGE_ENROLLMENT'
    | 'CLAIM'
    | 'PRIOR_AUTHORIZATION'
    | 'PAYMENT'
  sourceId: string
  basisAmountPaise: number
  rateBps: number
  amountPaise: number
  currency: 'INR'
  status: 'ACCRUED' | 'PAID' | 'VOID'
  memberId: string | null
  agentId: string | null
  occurredAt: Date
  createdAt: Date
}

export type CreateCommissionLedgerInput = Omit<
  CommissionLedgerRecord,
  'id' | 'createdAt' | 'status'
> & { status?: CommissionLedgerRecord['status'] }

export type CoverageFact = {
  coverageId: string
  memberId: string
  productId: string
  agentId: string | null
  lastEventType: string
  firstOccurredAt: Date
  lastOccurredAt: Date
}

export type ClaimFact = {
  aggregateId: string
  kind: 'CLAIM' | 'PRIOR_AUTHORIZATION'
  memberId: string
  coverageId: string
  reference: string | null
  status: string | null
  requestedAmountPaise: number | null
  claimedAmountPaise: number | null
  approvedAmountPaise: number | null
  payableAmountPaise: number | null
  firstOccurredAt: Date
  lastOccurredAt: Date
}

export type PaymentFact = {
  paymentId: string
  reference: string | null
  memberId: string
  coverageId: string
  productId: string | null
  agentId: string | null
  kind: 'PREMIUM'
  amountPaise: number
  currency: 'INR'
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED' | 'REFUNDED'
  provider: string
  providerPaymentId: string | null
  failureReason: string | null
  lastEventType: string
  firstOccurredAt: Date
  lastOccurredAt: Date
}

export type FinanceExportRecord = {
  id: string
  report: FinanceReportType
  from: Date
  to: Date
  groupBy: FinanceReportGroupBy
  rowCount: number
  exportedBy: string
  exportedAt: Date
  format: FinanceReportFormat
}

export type GroupedReportRow = {
  key: string
  count: number
  totalPaise: number | null
}
