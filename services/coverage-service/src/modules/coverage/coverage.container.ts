import { env } from '../../config/env.ts'
import { connectMongo } from '../../infrastructure/mongo.ts'
import { MongoCoverageRepository } from './coverage.mongoRepository.ts'
import type { CoverageRepository } from './coverage.repository.ts'
import type { CoverageStatus } from '@ehim/contracts'
import type {
  CoverageEventRecord,
  CoverageRecord,
  CreateRenewalNoticeInput,
  CreateCoverageInput,
  RenewalNoticeRecord,
} from './coverage.types.ts'
import {
  HttpClaimsIntake,
  HttpMemberDirectory,
  HttpQuoteGateway,
  type ClaimsIntake,
  type MemberDirectory,
  type QuoteGateway,
} from './coverage.downstream.ts'

class UninitializedCoverageRepository implements CoverageRepository {
  private fail(): never {
    throw new Error('Coverage repository has not been initialized')
  }

  createCoverageWithOutbox(
    _coverage: CreateCoverageInput,
    _event: Omit<CoverageEventRecord, 'id' | 'occurredAt' | 'coverageId'>,
  ): Promise<CoverageRecord> {
    return this.fail()
  }

  renewCoverage(
    _previousCoverageId: string,
    _coverage: CreateCoverageInput,
    _event: Omit<CoverageEventRecord, 'id' | 'occurredAt' | 'coverageId'>,
  ): Promise<CoverageRecord> {
    return this.fail()
  }

  transitionCoverageStatus(
    _coverageId: string,
    _fromStatuses: CoverageStatus[],
    _toStatus: CoverageStatus,
    _fields: { cancelledAt?: Date | null; cancellationReason?: string | null },
    _event: Omit<CoverageEventRecord, 'id' | 'occurredAt' | 'coverageId'>,
  ): Promise<CoverageRecord | undefined> {
    return this.fail()
  }

  findCoverageById(_id: string): Promise<CoverageRecord | undefined> {
    return this.fail()
  }

  findCoverageByIdempotencyKey(_userId: string, _key: string): Promise<CoverageRecord | undefined> {
    return this.fail()
  }

  findCoverageByQuoteId(_quoteId: string): Promise<CoverageRecord | undefined> {
    return this.fail()
  }

  findCoverageByPreviousCoverageId(_previousCoverageId: string): Promise<CoverageRecord | undefined> {
    return this.fail()
  }

  listCoveragesForUser(_userId: string, _limit: number): Promise<CoverageRecord[]> {
    return this.fail()
  }

  listCoveragesForMember(
    _memberId: string,
    _productId: string | undefined,
    _status: CoverageRecord['status'] | undefined,
  ): Promise<CoverageRecord[]> {
    return this.fail()
  }

  listCoveragesEndingBetween(_from: Date, _to: Date): Promise<CoverageRecord[]> {
    return this.fail()
  }

  createRenewalNoticeWithOutbox(
    _notice: CreateRenewalNoticeInput,
    _event: Omit<CoverageEventRecord, 'id' | 'occurredAt' | 'coverageId'>,
    _coverageId: string,
  ): Promise<boolean> {
    return this.fail()
  }

  listRenewalNotices(_userId: string, _unreadOnly: boolean, _limit: number): Promise<RenewalNoticeRecord[]> {
    return this.fail()
  }

  markRenewalNoticeRead(
    _userId: string,
    _noticeId: string,
    _readAt: Date,
  ): Promise<RenewalNoticeRecord | undefined> {
    return this.fail()
  }
}

class DelegatingCoverageRepository implements CoverageRepository {
  private delegate: CoverageRepository = new UninitializedCoverageRepository()

  setDelegate(repository: CoverageRepository) {
    this.delegate = repository
  }

  createCoverageWithOutbox(
    coverage: CreateCoverageInput,
    event: Omit<CoverageEventRecord, 'id' | 'occurredAt' | 'coverageId'>,
  ) {
    return this.delegate.createCoverageWithOutbox(coverage, event)
  }

  renewCoverage(
    previousCoverageId: string,
    coverage: CreateCoverageInput,
    event: Omit<CoverageEventRecord, 'id' | 'occurredAt' | 'coverageId'>,
  ) {
    return this.delegate.renewCoverage(previousCoverageId, coverage, event)
  }

  transitionCoverageStatus(
    coverageId: string,
    fromStatuses: CoverageStatus[],
    toStatus: CoverageStatus,
    fields: { cancelledAt?: Date | null; cancellationReason?: string | null },
    event: Omit<CoverageEventRecord, 'id' | 'occurredAt' | 'coverageId'>,
  ) {
    return this.delegate.transitionCoverageStatus(coverageId, fromStatuses, toStatus, fields, event)
  }

  findCoverageById(id: string) {
    return this.delegate.findCoverageById(id)
  }

  findCoverageByIdempotencyKey(userId: string, key: string) {
    return this.delegate.findCoverageByIdempotencyKey(userId, key)
  }

  findCoverageByQuoteId(quoteId: string) {
    return this.delegate.findCoverageByQuoteId(quoteId)
  }

  findCoverageByPreviousCoverageId(previousCoverageId: string) {
    return this.delegate.findCoverageByPreviousCoverageId(previousCoverageId)
  }

  listCoveragesForUser(userId: string, limit: number) {
    return this.delegate.listCoveragesForUser(userId, limit)
  }

  listCoveragesForMember(
    memberId: string,
    productId: string | undefined,
    status: CoverageRecord['status'] | undefined,
  ) {
    return this.delegate.listCoveragesForMember(memberId, productId, status)
  }

  listCoveragesEndingBetween(from: Date, to: Date) {
    return this.delegate.listCoveragesEndingBetween(from, to)
  }

  createRenewalNoticeWithOutbox(
    notice: CreateRenewalNoticeInput,
    event: Omit<CoverageEventRecord, 'id' | 'occurredAt' | 'coverageId'>,
    coverageId: string,
  ) {
    return this.delegate.createRenewalNoticeWithOutbox(notice, event, coverageId)
  }

  listRenewalNotices(userId: string, unreadOnly: boolean, limit: number) {
    return this.delegate.listRenewalNotices(userId, unreadOnly, limit)
  }

  markRenewalNoticeRead(userId: string, noticeId: string, readAt: Date) {
    return this.delegate.markRenewalNoticeRead(userId, noticeId, readAt)
  }
}

export const coverageRepository = new DelegatingCoverageRepository()

export const memberDirectory: MemberDirectory = new HttpMemberDirectory()
export const quoteGateway: QuoteGateway = new HttpQuoteGateway()
export const claimsIntake: ClaimsIntake = new HttpClaimsIntake()

export async function initCoverageRepository() {
  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI is required for the coverage repository')
  }

  await connectMongo()
  coverageRepository.setDelegate(new MongoCoverageRepository())
}
