import type { UnderwritingCaseRecord } from './underwriting.types.ts'

export type ListUnderwritingCasesFilter = {
  status?: UnderwritingCaseRecord['status'] | undefined
  assignedTo?: string | undefined
  limit: number
}

export interface UnderwritingRepository {
  findCaseById(id: string): Promise<UnderwritingCaseRecord | undefined>
  listCases(filter: ListUnderwritingCasesFilter): Promise<UnderwritingCaseRecord[]>
  startReview(
    id: string,
    subject: string,
    actorName: string,
    at: Date,
  ): Promise<UnderwritingCaseRecord | undefined>
  decide(
    id: string,
    input: {
      decision: 'APPROVED' | 'DECLINED'
      decidedBy: string
      decidedByName: string
      rationale: string
      at: Date
    },
  ): Promise<UnderwritingCaseRecord | undefined>
}
