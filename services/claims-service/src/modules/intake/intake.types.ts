import type {
  AutoAdjudication,
  ClaimCoveredMember,
  ClaimDecisionSource,
  ClaimSignal,
  ClaimStatus,
  IntakeStatusHistoryEntry,
  PriorAuthorizationStatus,
} from '@ehim/contracts'

export type IntakeEventType =
  | 'claims.prior_authorization.submitted'
  | 'claims.prior_authorization.decided'
  | 'claims.claim.received'
  | 'claims.claim.decided'

export type PriorAuthorizationRecord = {
  id: string
  reference: string
  memberId: string
  coverageId: string
  productId: string | null
  productName: string | null
  planVersionId: string | null
  userId: string
  providerId: string | null
  providerName: string | null
  procedureCode: string
  procedureDescription: string | null
  serviceDate: Date
  requestedAmountPaise: number | null
  approvedAmountPaise: number | null
  coveredMember: ClaimCoveredMember | null
  status: PriorAuthorizationStatus
  statusHistory: IntakeStatusHistoryEntry[]
  idempotencyKey: string
  createdAt: Date
  updatedAt: Date
}

export type ClaimRecord = {
  id: string
  reference: string
  memberId: string
  coverageId: string
  productId: string | null
  productName: string | null
  planVersionId: string | null
  userId: string
  providerId: string | null
  providerName: string | null
  priorAuthorizationId: string | null
  serviceDateFrom: Date
  serviceDateTo: Date | null
  diagnosisCodes: string[]
  procedureCodes: string[]
  description: string | null
  claimedAmountPaise: number
  approvedAmountPaise: number | null
  deductiblePaise: number | null
  copayPaise: number | null
  payableAmountPaise: number | null
  coveredMember: ClaimCoveredMember | null
  status: ClaimStatus
  statusHistory: IntakeStatusHistoryEntry[]
  signals: ClaimSignal[]
  decisionSource: ClaimDecisionSource | null
  autoAdjudication: AutoAdjudication | null
  idempotencyKey: string
  createdAt: Date
  updatedAt: Date
}

export type IntakeEventRecord = {
  id: string
  type: IntakeEventType
  memberId: string
  coverageId: string
  priorAuthorizationId?: string
  claimId?: string
  status?: string
  reference?: string
  requestedAmountPaise?: number | undefined
  claimedAmountPaise?: number | undefined
  approvedAmountPaise?: number | undefined
  payableAmountPaise?: number | undefined
  occurredAt: Date
}

export type CreatePriorAuthorizationInput = {
  memberId: string
  coverageId: string
  productId: string | null
  productName?: string | null
  planVersionId: string | null
  userId: string
  providerId: string | null
  providerName?: string | null
  procedureCode: string
  procedureDescription: string | null
  serviceDate: Date
  requestedAmountPaise: number | null
  coveredMember: ClaimCoveredMember | null
  idempotencyKey: string
}

export type CreateClaimInput = {
  memberId: string
  coverageId: string
  productId: string | null
  productName?: string | null
  planVersionId: string | null
  userId: string
  providerId: string | null
  providerName?: string | null
  priorAuthorizationId: string | null
  serviceDateFrom: Date
  serviceDateTo: Date | null
  diagnosisCodes: string[]
  procedureCodes: string[]
  description: string | null
  claimedAmountPaise: number
  coveredMember: ClaimCoveredMember | null
  signals: ClaimSignal[]
  idempotencyKey: string
}

export type ClaimSettlement = {
  deductiblePaise: number
  copayPaise: number
  payableAmountPaise: number
}

export type IntakeStatusTransition = {
  status: string
  approvedAmountPaise?: number | null
  settlement?: ClaimSettlement | null
  decisionSource?: ClaimDecisionSource | null
  autoAdjudication?: AutoAdjudication | null
  historyEntry: {
    status: string
    changedAt: Date
    changedBy: string
    note: string | null
  }
  event?: Omit<IntakeEventRecord, 'id' | 'occurredAt'>
}

export type PriorAuthorizationListFilter = {
  userId?: string | undefined
  memberId?: string | undefined
  providerId?: string | undefined
  status?: PriorAuthorizationStatus | undefined
  statuses?: PriorAuthorizationStatus[] | undefined
  limit: number
}

export type ClaimListFilter = {
  userId?: string | undefined
  memberId?: string | undefined
  providerId?: string | undefined
  status?: ClaimStatus | undefined
  statuses?: ClaimStatus[] | undefined
  limit: number
}

export type OverlappingClaimFilter = {
  memberId: string
  coverageId: string
  serviceDateFrom: Date
  serviceDateTo: Date
  limit: number
}
