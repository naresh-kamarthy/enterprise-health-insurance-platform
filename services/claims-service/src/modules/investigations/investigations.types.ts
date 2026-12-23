import type {
  InvestigationFinding,
  InvestigationOutcome,
  InvestigationRecommendation,
  InvestigationStatus,
  InvestigationSubjectType,
  IntakeStatusHistoryEntry,
} from '@ehim/contracts'

export type InvestigationEventType = 'claims.investigation.updated'

export type StoredInvestigationFinding = Omit<InvestigationFinding, 'createdAt'> & {
  createdAt: Date
}

export type StoredInvestigationStatusHistoryEntry = Omit<
  IntakeStatusHistoryEntry,
  'changedAt'
> & { changedAt: Date }

export type InvestigationRecord = {
  id: string
  reference: string
  subjectType: InvestigationSubjectType
  subjectId: string
  memberId: string
  providerId: string | null
  userId: string
  status: InvestigationStatus
  assignedTo: string | null
  findings: InvestigationFinding[]
  recommendation: InvestigationRecommendation
  recommendationNote: string | null
  outcome: InvestigationOutcome | null
  statusHistory: IntakeStatusHistoryEntry[]
  idempotencyKey: string
  createdAt: Date
  updatedAt: Date
}

export type InvestigationEventRecord = {
  id: string
  type: InvestigationEventType
  investigationId: string
  subjectType: InvestigationSubjectType
  subjectId: string
  memberId: string | null
  status: InvestigationStatus
  reference: string
  recommendation?: InvestigationRecommendation
  outcome?: InvestigationOutcome | null
  occurredAt: Date
}

export type CreateInvestigationInput = {
  subjectType: InvestigationSubjectType
  subjectId: string
  memberId: string
  providerId: string | null
  userId: string
  idempotencyKey: string
}

export type InvestigationUpdate = {
  status?: InvestigationStatus
  assignedTo?: string | null
  finding?: InvestigationFinding
  recommendation?: InvestigationRecommendation
  recommendationNote?: string | null
  outcome?: InvestigationOutcome | null
  historyEntry: {
    status: string
    changedAt: Date
    changedBy: string
    note: string | null
  }
  event?: Omit<InvestigationEventRecord, 'id' | 'occurredAt'>
}

export type InvestigationListFilter = {
  subjectType?: InvestigationSubjectType
  subjectId?: string
  status?: InvestigationStatus
  statuses?: InvestigationStatus[]
  assignedTo?: string
  createdBy?: string
  limit: number
}
