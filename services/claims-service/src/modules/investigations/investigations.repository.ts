import type {
  CreateInvestigationInput,
  InvestigationEventRecord,
  InvestigationListFilter,
  InvestigationRecord,
  InvestigationUpdate,
} from './investigations.types.ts'

export interface InvestigationRepository {
  createInvestigationWithOutbox(
    investigation: CreateInvestigationInput,
    event: Omit<InvestigationEventRecord, 'id' | 'occurredAt'>,
  ): Promise<InvestigationRecord>
  findInvestigationById(id: string): Promise<InvestigationRecord | undefined>
  findInvestigationByIdempotencyKey(
    userId: string,
    key: string,
  ): Promise<InvestigationRecord | undefined>
  findOpenInvestigationForSubject(
    subjectType: InvestigationRecord['subjectType'],
    subjectId: string,
  ): Promise<InvestigationRecord | undefined>
  applyInvestigationUpdate(
    id: string,
    fromStatuses: InvestigationRecord['status'][],
    update: InvestigationUpdate,
  ): Promise<InvestigationRecord | undefined>
  listInvestigations(filter: InvestigationListFilter): Promise<InvestigationRecord[]>
}
