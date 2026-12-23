import { env } from '../../config/env.ts'
import { connectMongo } from '../../infrastructure/mongo.ts'
import { MongoIntakeRepository } from './intake.mongoRepository.ts'
import type { IntakeRepository } from './intake.repository.ts'
import {
  HttpCoverageGateway,
  HttpMemberDirectory,
  HttpProductCatalog,
  HttpProviderDirectory,
  type CoverageGateway,
  type MemberDirectory,
  type ProductCatalog,
  type ProviderDirectory,
} from './intake.downstream.ts'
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

class UninitializedIntakeRepository implements IntakeRepository {
  private fail(): never {
    throw new Error('Intake repository has not been initialized')
  }

  createPriorAuthorizationWithOutbox(
    _priorAuthorization: CreatePriorAuthorizationInput,
    _event: Omit<IntakeEventRecord, 'id' | 'occurredAt'>,
  ): Promise<PriorAuthorizationRecord> {
    return this.fail()
  }

  createClaimWithOutbox(
    _claim: CreateClaimInput,
    _event: Omit<IntakeEventRecord, 'id' | 'occurredAt'>,
  ): Promise<ClaimRecord> {
    return this.fail()
  }

  findPriorAuthorizationById(_id: string): Promise<PriorAuthorizationRecord | undefined> {
    return this.fail()
  }

  findClaimById(_id: string): Promise<ClaimRecord | undefined> {
    return this.fail()
  }

  findPriorAuthorizationByIdempotencyKey(
    _userId: string,
    _key: string,
  ): Promise<PriorAuthorizationRecord | undefined> {
    return this.fail()
  }

  findClaimByIdempotencyKey(_userId: string, _key: string): Promise<ClaimRecord | undefined> {
    return this.fail()
  }

  findOpenPriorAuthorizationDuplicate(
    _memberId: string,
    _coverageId: string,
    _procedureCode: string,
    _serviceDate: Date,
  ): Promise<PriorAuthorizationRecord | undefined> {
    return this.fail()
  }

  findDuplicateClaim(
    _memberId: string,
    _coverageId: string,
    _serviceDateFrom: Date,
    _serviceDateTo: Date | null,
    _claimedAmountPaise: number,
  ): Promise<ClaimRecord | undefined> {
    return this.fail()
  }

  listPriorAuthorizations(
    _filter: PriorAuthorizationListFilter,
  ): Promise<PriorAuthorizationRecord[]> {
    return this.fail()
  }

  listClaims(_filter: ClaimListFilter): Promise<ClaimRecord[]> {
    return this.fail()
  }

  findOverlappingClaims(_filter: OverlappingClaimFilter): Promise<ClaimRecord[]> {
    return this.fail()
  }

  sumCoveragePayout(_coverageId: string, _excludeClaimId: string): Promise<number> {
    return this.fail()
  }

  countOpenIntakeByCoverage(
    _coverageId: string,
  ): Promise<{ claims: number; priorAuthorizations: number }> {
    return this.fail()
  }

  transitionPriorAuthorization(
    _id: string,
    _fromStatuses: PriorAuthorizationRecord['status'][],
    _toStatus: PriorAuthorizationRecord['status'],
    _transition: IntakeStatusTransition,
  ): Promise<PriorAuthorizationRecord | undefined> {
    return this.fail()
  }

  transitionClaim(
    _id: string,
    _fromStatuses: ClaimRecord['status'][],
    _toStatus: ClaimRecord['status'],
    _transition: IntakeStatusTransition,
  ): Promise<ClaimRecord | undefined> {
    return this.fail()
  }

  updateClaimSignalStatus(
    _claimId: string,
    _signalId: string,
    _status: 'ACKNOWLEDGED' | 'DISMISSED',
  ): Promise<boolean> {
    return this.fail()
  }
}

class DelegatingIntakeRepository implements IntakeRepository {
  private delegate: IntakeRepository = new UninitializedIntakeRepository()

  setDelegate(repository: IntakeRepository) {
    this.delegate = repository
  }

  createPriorAuthorizationWithOutbox(
    priorAuthorization: CreatePriorAuthorizationInput,
    event: Omit<IntakeEventRecord, 'id' | 'occurredAt'>,
  ) {
    return this.delegate.createPriorAuthorizationWithOutbox(priorAuthorization, event)
  }

  createClaimWithOutbox(claim: CreateClaimInput, event: Omit<IntakeEventRecord, 'id' | 'occurredAt'>) {
    return this.delegate.createClaimWithOutbox(claim, event)
  }

  findPriorAuthorizationById(id: string) {
    return this.delegate.findPriorAuthorizationById(id)
  }

  findClaimById(id: string) {
    return this.delegate.findClaimById(id)
  }

  findPriorAuthorizationByIdempotencyKey(userId: string, key: string) {
    return this.delegate.findPriorAuthorizationByIdempotencyKey(userId, key)
  }

  findClaimByIdempotencyKey(userId: string, key: string) {
    return this.delegate.findClaimByIdempotencyKey(userId, key)
  }

  findOpenPriorAuthorizationDuplicate(
    memberId: string,
    coverageId: string,
    procedureCode: string,
    serviceDate: Date,
  ) {
    return this.delegate.findOpenPriorAuthorizationDuplicate(
      memberId,
      coverageId,
      procedureCode,
      serviceDate,
    )
  }

  findDuplicateClaim(
    memberId: string,
    coverageId: string,
    serviceDateFrom: Date,
    serviceDateTo: Date | null,
    claimedAmountPaise: number,
  ) {
    return this.delegate.findDuplicateClaim(
      memberId,
      coverageId,
      serviceDateFrom,
      serviceDateTo,
      claimedAmountPaise,
    )
  }

  listPriorAuthorizations(filter: PriorAuthorizationListFilter) {
    return this.delegate.listPriorAuthorizations(filter)
  }

  listClaims(filter: ClaimListFilter) {
    return this.delegate.listClaims(filter)
  }

  findOverlappingClaims(filter: OverlappingClaimFilter) {
    return this.delegate.findOverlappingClaims(filter)
  }

  sumCoveragePayout(coverageId: string, excludeClaimId: string) {
    return this.delegate.sumCoveragePayout(coverageId, excludeClaimId)
  }

  countOpenIntakeByCoverage(coverageId: string) {
    return this.delegate.countOpenIntakeByCoverage(coverageId)
  }

  transitionPriorAuthorization(
    id: string,
    fromStatuses: PriorAuthorizationRecord['status'][],
    toStatus: PriorAuthorizationRecord['status'],
    transition: IntakeStatusTransition,
  ) {
    return this.delegate.transitionPriorAuthorization(id, fromStatuses, toStatus, transition)
  }

  transitionClaim(
    id: string,
    fromStatuses: ClaimRecord['status'][],
    toStatus: ClaimRecord['status'],
    transition: IntakeStatusTransition,
  ) {
    return this.delegate.transitionClaim(id, fromStatuses, toStatus, transition)
  }

  updateClaimSignalStatus(claimId: string, signalId: string, status: 'ACKNOWLEDGED' | 'DISMISSED') {
    return this.delegate.updateClaimSignalStatus(claimId, signalId, status)
  }
}

export const intakeRepository = new DelegatingIntakeRepository()

export const coverageGateway: CoverageGateway = new HttpCoverageGateway()
export const providerDirectory: ProviderDirectory = new HttpProviderDirectory()
export const productCatalog: ProductCatalog = new HttpProductCatalog()
export const memberDirectory: MemberDirectory = new HttpMemberDirectory()

export async function initIntakeRepository() {
  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI is required for the intake repository')
  }

  await connectMongo()
  intakeRepository.setDelegate(new MongoIntakeRepository())
}
