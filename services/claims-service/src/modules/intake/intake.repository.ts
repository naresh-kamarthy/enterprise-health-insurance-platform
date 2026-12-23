import type {
  ClaimListFilter,
  ClaimRecord,
  CreateClaimInput,
  CreatePriorAuthorizationInput,
  IntakeEventRecord,
  IntakeStatusTransition,
  OverlappingClaimFilter,
  PriorAuthorizationListFilter,
  PriorAuthorizationRecord,
} from './intake.types.ts'

export interface IntakeRepository {
  createPriorAuthorizationWithOutbox(
    priorAuthorization: CreatePriorAuthorizationInput,
    event: Omit<IntakeEventRecord, 'id' | 'occurredAt'>,
  ): Promise<PriorAuthorizationRecord>
  createClaimWithOutbox(
    claim: CreateClaimInput,
    event: Omit<IntakeEventRecord, 'id' | 'occurredAt'>,
  ): Promise<ClaimRecord>
  findPriorAuthorizationById(id: string): Promise<PriorAuthorizationRecord | undefined>
  findClaimById(id: string): Promise<ClaimRecord | undefined>
  findPriorAuthorizationByIdempotencyKey(
    userId: string,
    key: string,
  ): Promise<PriorAuthorizationRecord | undefined>
  findClaimByIdempotencyKey(userId: string, key: string): Promise<ClaimRecord | undefined>
  findOpenPriorAuthorizationDuplicate(
    memberId: string,
    coverageId: string,
    procedureCode: string,
    serviceDate: Date,
  ): Promise<PriorAuthorizationRecord | undefined>
  findDuplicateClaim(
    memberId: string,
    coverageId: string,
    serviceDateFrom: Date,
    serviceDateTo: Date | null,
    claimedAmountPaise: number,
  ): Promise<ClaimRecord | undefined>
  listPriorAuthorizations(
    filter: PriorAuthorizationListFilter,
  ): Promise<PriorAuthorizationRecord[]>
  listClaims(filter: ClaimListFilter): Promise<ClaimRecord[]>
  findOverlappingClaims(filter: OverlappingClaimFilter): Promise<ClaimRecord[]>
  sumCoveragePayout(coverageId: string, excludeClaimId: string): Promise<number>
  countOpenIntakeByCoverage(
    coverageId: string,
  ): Promise<{ claims: number; priorAuthorizations: number }>
  transitionPriorAuthorization(
    id: string,
    fromStatuses: PriorAuthorizationRecord['status'][],
    toStatus: PriorAuthorizationRecord['status'],
    transition: IntakeStatusTransition,
  ): Promise<PriorAuthorizationRecord | undefined>
  transitionClaim(
    id: string,
    fromStatuses: ClaimRecord['status'][],
    toStatus: ClaimRecord['status'],
    transition: IntakeStatusTransition,
  ): Promise<ClaimRecord | undefined>
  updateClaimSignalStatus(
    claimId: string,
    signalId: string,
    status: 'ACKNOWLEDGED' | 'DISMISSED',
  ): Promise<boolean>
}
