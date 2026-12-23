import type {
  ProductCoverageType,
  QuoteCoveredMember,
  UnderwritingCaseStatus,
} from '@ehim/contracts'

export type UnderwritingStatusHistoryEntry = {
  status: string
  changedAt: Date
  changedBy: string
  changedByName?: string | null
  note: string | null
}

export type UnderwritingCaseRecord = {
  id: string
  quoteId: string
  memberId: string
  userId: string
  agentId: string | null
  memberName: string | null
  productName: string | null
  agentName: string | null
  productId: string
  planVersionId: string
  planVersion: number
  coverageType: ProductCoverageType
  members: QuoteCoveredMember[]
  totalPremiumPaise: number
  currency: 'INR'
  status: UnderwritingCaseStatus
  assignedTo: string | null
  assignedToName: string | null
  rationale: string | null
  decidedBy: string | null
  decidedByName: string | null
  decidedAt: Date | null
  statusHistory: UnderwritingStatusHistoryEntry[]
  createdAt: Date
  updatedAt: Date
}

export type NewUnderwritingCaseInput = {
  memberId: string
  userId: string
  agentId: string | null
  memberName?: string | undefined
  productName?: string | undefined
  agentName?: string | undefined
  createdByName?: string | undefined
  productId: string
  planVersionId: string
  planVersion: number
  coverageType: ProductCoverageType
  members: QuoteCoveredMember[]
  totalPremiumPaise: number
}
