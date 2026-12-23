import type {
  ProductCoverageType,
  QuoteCoveredMember,
  QuotePremiumBreakdown,
  QuoteStatus,
  UnderwritingStatus,
} from '@ehim/contracts'

export type QuoteRecord = {
  id: string
  memberId: string
  userId: string
  agentId: string | null
  agentName: string | null
  productId: string
  productName: string | null
  planVersionId: string
  planVersion: number
  coverageType: ProductCoverageType
  members: QuoteCoveredMember[]
  premium: QuotePremiumBreakdown
  status: QuoteStatus
  underwritingStatus: UnderwritingStatus
  underwritingCaseId: string | null
  expiresAt: Date
  createdAt: Date
}

export type CreateQuoteRecordInput = {
  memberId: string
  userId: string
  agentId?: string | null
  agentName?: string | null
  productId: string
  productName?: string | null
  planVersionId: string
  planVersion: number
  coverageType: ProductCoverageType
  members: QuoteCoveredMember[]
  premium: QuotePremiumBreakdown
  expiresAt: Date
}
