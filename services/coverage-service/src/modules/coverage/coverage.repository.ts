import type { CoverageStatus } from '@ehim/contracts'
import type {
  CoverageEventRecord,
  CoverageRecord,
  CreateRenewalNoticeInput,
  CreateCoverageInput,
  RenewalNoticeRecord,
} from './coverage.types.ts'

export interface CoverageRepository {
  createCoverageWithOutbox(
    coverage: CreateCoverageInput,
    event: Omit<CoverageEventRecord, 'id' | 'occurredAt' | 'coverageId'>,
  ): Promise<CoverageRecord>
  renewCoverage(
    previousCoverageId: string,
    coverage: CreateCoverageInput,
    event: Omit<CoverageEventRecord, 'id' | 'occurredAt' | 'coverageId'>,
  ): Promise<CoverageRecord>
  transitionCoverageStatus(
    coverageId: string,
    fromStatuses: CoverageStatus[],
    toStatus: CoverageStatus,
    fields: { cancelledAt?: Date | null; cancellationReason?: string | null },
    event: Omit<CoverageEventRecord, 'id' | 'occurredAt' | 'coverageId'>,
  ): Promise<CoverageRecord | undefined>
  findCoverageById(id: string): Promise<CoverageRecord | undefined>
  findCoverageByIdempotencyKey(userId: string, key: string): Promise<CoverageRecord | undefined>
  findCoverageByQuoteId(quoteId: string): Promise<CoverageRecord | undefined>
  findCoverageByPreviousCoverageId(previousCoverageId: string): Promise<CoverageRecord | undefined>
  listCoveragesForUser(userId: string, limit: number): Promise<CoverageRecord[]>
  listCoveragesForMember(
    memberId: string,
    productId: string | undefined,
    status: CoverageStatus | undefined,
  ): Promise<CoverageRecord[]>
  listCoveragesEndingBetween(from: Date, to: Date): Promise<CoverageRecord[]>
  createRenewalNoticeWithOutbox(
    notice: CreateRenewalNoticeInput,
    event: Omit<CoverageEventRecord, 'id' | 'occurredAt' | 'coverageId'>,
    coverageId: string,
  ): Promise<boolean>
  listRenewalNotices(userId: string, unreadOnly: boolean, limit: number): Promise<RenewalNoticeRecord[]>
  markRenewalNoticeRead(userId: string, noticeId: string, readAt: Date): Promise<RenewalNoticeRecord | undefined>
}
