import type {
  Coverage,
  CoverageEligibilityResponse,
  CoverageStatus,
  EnrollmentConsent,
  Principal,
  PremiumRating,
  Quote,
  RenewalNotice,
  RenewalPreviewResponse,
} from '@ehim/contracts'
import { env } from '../../config/env.ts'
import {
  claimsIntake,
  memberDirectory,
  quoteGateway,
  coverageRepository,
} from './coverage.container.ts'
import { DownstreamError } from './coverage.downstream.ts'
import type { CoverageRecord, RenewalNoticeRecord } from './coverage.types.ts'

const ENROLL_ROLES = ['POLICYHOLDER', 'AGENT', 'PLATFORM_ADMIN'] as const
const STAFF_ROLES = ['AGENT', 'UNDERWRITER', 'PROVIDER_STAFF', 'CLAIMS_ANALYST', 'PLATFORM_ADMIN'] as const
const SELF_ROLES = ['POLICYHOLDER'] as const
const RENEW_ROLES = ['POLICYHOLDER', 'AGENT', 'PLATFORM_ADMIN'] as const
const RENEWAL_NOTICE_DAYS = [1, 7, 30] as const
const DAY_MS = 24 * 60 * 60 * 1000

function effectiveStatus(record: CoverageRecord): CoverageStatus {
  if (record.status === 'ACTIVE' && record.coverageEnd.getTime() <= Date.now()) {
    return 'LAPSED'
  }
  return record.status
}

function toIsoDate(date: Date) {
  return date.toISOString().slice(0, 10)
}

function addMonthsUtc(date: Date, months: number) {
  const result = new Date(date)
  result.setUTCMonth(result.getUTCMonth() + months)
  return result
}

export function toCoverageResponse(record: CoverageRecord): Coverage {
  return {
    id: record.id,
    memberId: record.memberId,
    userId: record.userId,
    agentId: record.agentId,
    quoteId: record.quoteId,
    productId: record.productId,
    productName: record.productName,
    planVersionId: record.planVersionId,
    planVersion: record.planVersion,
    coverageType: record.coverageType,
    members: record.members,
    premium: record.premium,
    status: effectiveStatus(record),
    consents: record.consents,
    coverageStart: toIsoDate(record.coverageStart),
    coverageEnd: toIsoDate(record.coverageEnd),
    previousCoverageId: record.previousCoverageId,
    activatedAt: record.activatedAt ? record.activatedAt.toISOString() : null,
    renewalAcceptedAt: record.renewalAcceptedAt ? record.renewalAcceptedAt.toISOString() : null,
    cancelledAt: record.cancelledAt ? record.cancelledAt.toISOString() : null,
    cancellationReason: record.cancellationReason,
    createdAt: record.createdAt.toISOString(),
  }
}

function toRenewalNoticeResponse(record: RenewalNoticeRecord): RenewalNotice {
  return {
    id: record.id,
    coverageId: record.coverageId,
    message: record.message,
    renewalDate: toIsoDate(record.renewalDate),
    daysBeforeRenewal: record.daysBeforeRenewal,
    createdAt: record.createdAt.toISOString(),
    readAt: record.readAt?.toISOString() ?? null,
  }
}

function hasAnyRole(principal: Principal, roles: readonly string[]) {
  return principal.roles.some((role) => roles.includes(role))
}

function isDuplicateKeyError(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: number }).code === 11000
  )
}

function canViewCoverage(principal: Principal, coverage: CoverageRecord) {
  return coverage.userId === principal.subject || hasAnyRole(principal, STAFF_ROLES)
}

export type EnrollResult =
  | { ok: true; coverage: Coverage; replayed: boolean }
  | {
      ok: false
      reason:
        | 'FORBIDDEN'
        | 'PROFILE_NOT_FOUND'
        | 'QUOTE_NOT_FOUND'
        | 'QUOTE_NOT_ACCEPTABLE'
        | 'UNDERWRITING_PENDING'
        | 'UNDERWRITING_DECLINED'
        | 'COVERAGE_EXISTS'
        | 'DOWNSTREAM_UNAVAILABLE'
    }

export async function enrollFromQuote(
  principal: Principal,
  accessToken: string,
  idempotencyKey: string,
  input: { quoteId: string; consents: EnrollmentConsent[] },
): Promise<EnrollResult> {
  if (!hasAnyRole(principal, ENROLL_ROLES)) return { ok: false, reason: 'FORBIDDEN' }

  let profile
  let quote: Quote | undefined
  try {
    profile = await memberDirectory.getMyProfile(accessToken)
    quote = await quoteGateway.getQuote(accessToken, input.quoteId)
  } catch (error) {
    if (error instanceof DownstreamError) return { ok: false, reason: 'DOWNSTREAM_UNAVAILABLE' }
    throw error
  }

  if (!profile) return { ok: false, reason: 'PROFILE_NOT_FOUND' }
  if (!quote || quote.memberId !== profile.id) return { ok: false, reason: 'QUOTE_NOT_FOUND' }
  if (quote.underwritingStatus === 'PENDING' || quote.underwritingStatus === 'UNDER_REVIEW') {
    return { ok: false, reason: 'UNDERWRITING_PENDING' }
  }
  if (quote.underwritingStatus === 'DECLINED') {
    return { ok: false, reason: 'UNDERWRITING_DECLINED' }
  }

  const replayed = await coverageRepository.findCoverageByIdempotencyKey(
    principal.subject,
    idempotencyKey,
  )
  if (replayed) return { ok: true, coverage: toCoverageResponse(replayed), replayed: true }

  const existing = await coverageRepository.findCoverageByQuoteId(quote.id)
  if (existing) return { ok: false, reason: 'COVERAGE_EXISTS' }

  try {
    await quoteGateway.acceptQuote(accessToken, quote.id)
  } catch (error) {
    if (error instanceof DownstreamError) {
      if (error.status === 404) return { ok: false, reason: 'QUOTE_NOT_FOUND' }
      if (error.status === 409) return { ok: false, reason: 'QUOTE_NOT_ACCEPTABLE' }
      return { ok: false, reason: 'DOWNSTREAM_UNAVAILABLE' }
    }
    throw error
  }

  const acceptedAt = new Date().toISOString()
  const coverageStart = new Date()

  try {
    const coverage = await coverageRepository.createCoverageWithOutbox(
      {
        memberId: profile.id,
        userId: principal.subject,
        agentId: quote.agentId ?? null,
        quoteId: quote.id,
        productId: quote.productId,
        productName: quote.productName ?? null,
        planVersionId: quote.planVersionId,
        planVersion: quote.planVersion,
        coverageType: quote.coverageType,
        members: quote.members,
        premium: quote.premium,
        consents: input.consents.map((consent) => ({
          kind: consent.kind,
          version: consent.version,
          acceptedAt,
        })),
        idempotencyKey,
        coverageStart,
        coverageEnd: addMonthsUtc(coverageStart, env.COVERAGE_TERM_MONTHS),
        previousCoverageId: null,
      },
      {
        type: 'coverage.enrollment.activated',
        memberId: profile.id,
        productId: quote.productId,
        agentId: quote.agentId ?? null,
        totalPremiumPaise: quote.premium.totalPremiumPaise,
      },
    )
    return { ok: true, coverage: toCoverageResponse(coverage), replayed: false }
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      const byKey = await coverageRepository.findCoverageByIdempotencyKey(
        principal.subject,
        idempotencyKey,
      )
      if (byKey) return { ok: true, coverage: toCoverageResponse(byKey), replayed: true }
      return { ok: false, reason: 'COVERAGE_EXISTS' }
    }
    throw error
  }
}

export async function getCoverage(principal: Principal, coverageId: string) {
  const coverage = await coverageRepository.findCoverageById(coverageId)
  if (!coverage || !canViewCoverage(principal, coverage)) return undefined
  return toCoverageResponse(coverage)
}

export async function listMyCoverages(principal: Principal) {
  const coverages = await coverageRepository.listCoveragesForUser(principal.subject, 50)
  return coverages.map(toCoverageResponse)
}

export type EligibilityResult =
  | { ok: true; response: CoverageEligibilityResponse }
  | {
      ok: false
      reason: 'FORBIDDEN' | 'PROFILE_NOT_FOUND' | 'MEMBER_ID_REQUIRED' | 'DOWNSTREAM_UNAVAILABLE'
    }

export async function checkEligibility(
  principal: Principal,
  accessToken: string,
  query: { productId?: string | undefined; memberId?: string | undefined },
): Promise<EligibilityResult> {
  const isSelfRole = hasAnyRole(principal, SELF_ROLES)
  const isStaff = hasAnyRole(principal, STAFF_ROLES)
  if (!isSelfRole && !isStaff) return { ok: false, reason: 'FORBIDDEN' }

  let memberId = query.memberId

  if (memberId && isSelfRole && !isStaff) {
    let profile
    try {
      profile = await memberDirectory.getMyProfile(accessToken)
    } catch (error) {
      if (error instanceof DownstreamError) return { ok: false, reason: 'DOWNSTREAM_UNAVAILABLE' }
      throw error
    }
    if (!profile || profile.id !== memberId) return { ok: false, reason: 'FORBIDDEN' }
  } else if (!memberId) {
    if (!isSelfRole) return { ok: false, reason: 'MEMBER_ID_REQUIRED' }
    let profile
    try {
      profile = await memberDirectory.getMyProfile(accessToken)
    } catch (error) {
      if (error instanceof DownstreamError) return { ok: false, reason: 'DOWNSTREAM_UNAVAILABLE' }
      throw error
    }
    if (!profile) return { ok: false, reason: 'PROFILE_NOT_FOUND' }
    memberId = profile.id
  }

  const records = await coverageRepository.listCoveragesForMember(
    memberId,
    query.productId,
    'ACTIVE',
  )
  const coverages = records.filter((record) => effectiveStatus(record) === 'ACTIVE')

  return {
    ok: true,
    response: {
      eligible: coverages.length > 0,
      memberId,
      productId: query.productId ?? null,
      coverages: coverages.map(toCoverageResponse),
    },
  }
}

export type PreviewResult =
  | { ok: true; preview: RenewalPreviewResponse }
  | {
      ok: false
      reason:
        | 'NOT_FOUND'
        | 'FORBIDDEN'
        | 'NOT_RENEWABLE'
        | 'ALREADY_RENEWED'
        | 'RENEWAL_WINDOW_CLOSED'
        | 'DOWNSTREAM_UNAVAILABLE'
    }

function renewalWindowOpen(record: CoverageRecord) {
  const graceEnd = record.coverageEnd.getTime() + env.RENEWAL_GRACE_DAYS * 24 * 60 * 60 * 1000
  return Date.now() <= graceEnd
}

async function rateCoverageMembers(
  accessToken: string,
  coverage: CoverageRecord,
): Promise<PremiumRating | undefined> {
  try {
    return await quoteGateway.rateMembers(accessToken, {
      productId: coverage.productId,
      members: coverage.members.map((member) => ({
        memberRef: member.memberRef,
        relationship: member.relationship,
        dateOfBirth: member.dateOfBirth,
      })),
    })
  } catch (error) {
    if (error instanceof DownstreamError) return undefined
    throw error
  }
}

export async function renewalPreview(
  principal: Principal,
  accessToken: string,
  coverageId: string,
): Promise<PreviewResult> {
  const coverage = await coverageRepository.findCoverageById(coverageId)
  if (!coverage || !canViewCoverage(principal, coverage)) return { ok: false, reason: 'NOT_FOUND' }

  const status = effectiveStatus(coverage)
  const renewalStart = coverage.coverageEnd
  const renewalEnd = addMonthsUtc(coverage.coverageEnd, env.COVERAGE_TERM_MONTHS)

  const base = {
    coverageId: coverage.id,
    productId: coverage.productId,
    currentCoverageStart: toIsoDate(coverage.coverageStart),
    currentCoverageEnd: toIsoDate(coverage.coverageEnd),
    renewalCoverageStart: toIsoDate(renewalStart),
    renewalCoverageEnd: toIsoDate(renewalEnd),
    currentTotalPremiumPaise: coverage.premium.totalPremiumPaise,
  }

  if (coverage.status === 'RENEWED') {
    return {
      ok: true,
      preview: { ...base, rating: emptyRating(), renewable: false, reason: 'Coverage has already been renewed' },
    }
  }
  if (coverage.status !== 'ACTIVE' || status === 'CANCELLED' || status === 'PENDING') {
    return {
      ok: true,
      preview: { ...base, rating: emptyRating(), renewable: false, reason: 'Coverage is not renewable in its current state' },
    }
  }
  if (!renewalWindowOpen(coverage)) {
    return {
      ok: true,
      preview: { ...base, rating: emptyRating(), renewable: false, reason: 'The renewal window has closed' },
    }
  }

  const rating = await rateCoverageMembers(accessToken, coverage)
  if (!rating) return { ok: false, reason: 'DOWNSTREAM_UNAVAILABLE' }

  return {
    ok: true,
    preview: {
      ...base,
      rating,
      renewable: rating.eligible,
      reason: rating.eligible ? null : 'One or more members no longer meet the plan eligibility rules',
    },
  }
}

function emptyRating(): PremiumRating | null {
  return null
}

export type RenewResult =
  | { ok: true; coverage: Coverage; replayed: boolean }
  | {
      ok: false
      reason:
        | 'FORBIDDEN'
        | 'NOT_FOUND'
        | 'NOT_RENEWABLE'
        | 'ALREADY_RENEWED'
        | 'RENEWAL_WINDOW_CLOSED'
        | 'INELIGIBLE'
        | 'DOWNSTREAM_UNAVAILABLE'
      issues?: PremiumRating['issues']
    }

export async function renewCoverage(
  principal: Principal,
  accessToken: string,
  idempotencyKey: string,
  coverageId: string,
  consents: EnrollmentConsent[] | undefined,
): Promise<RenewResult> {
  if (!hasAnyRole(principal, RENEW_ROLES)) return { ok: false, reason: 'FORBIDDEN' }

  const replayed = await coverageRepository.findCoverageByIdempotencyKey(
    principal.subject,
    idempotencyKey,
  )
  if (replayed) return { ok: true, coverage: toCoverageResponse(replayed), replayed: true }

  const coverage = await coverageRepository.findCoverageById(coverageId)
  if (!coverage || coverage.userId !== principal.subject) {
    const visible = coverage && canViewCoverage(principal, coverage)
    if (!visible) return { ok: false, reason: 'NOT_FOUND' }
    return { ok: false, reason: 'FORBIDDEN' }
  }

  if (coverage.status === 'RENEWED') {
    const successor = await coverageRepository.findCoverageByPreviousCoverageId(coverage.id)
    if (successor) return { ok: true, coverage: toCoverageResponse(successor), replayed: true }
    return { ok: false, reason: 'ALREADY_RENEWED' }
  }
  if (coverage.status !== 'ACTIVE') return { ok: false, reason: 'NOT_RENEWABLE' }
  if (!renewalWindowOpen(coverage)) return { ok: false, reason: 'RENEWAL_WINDOW_CLOSED' }

  const rating = await rateCoverageMembers(accessToken, coverage)
  if (!rating) return { ok: false, reason: 'DOWNSTREAM_UNAVAILABLE' }
  if (!rating.eligible || !rating.premium) {
    return { ok: false, reason: 'INELIGIBLE', issues: rating.issues }
  }

  const acceptedAt = new Date().toISOString()
  const recordedConsents =
    consents && consents.length > 0
      ? consents.map((consent) => ({ kind: consent.kind, version: consent.version, acceptedAt }))
      : coverage.consents

  try {
    const renewed = await coverageRepository.renewCoverage(
      coverage.id,
      {
        memberId: coverage.memberId,
        userId: coverage.userId,
        agentId: coverage.agentId,
        quoteId: `renewal:${coverage.id}`,
        productId: coverage.productId,
        productName: coverage.productName,
        planVersionId: rating.planVersionId,
        planVersion: rating.planVersion,
        coverageType: coverage.coverageType,
        members: coverage.members,
        premium: rating.premium,
        consents: recordedConsents,
        idempotencyKey,
        coverageStart: coverage.coverageEnd,
        coverageEnd: addMonthsUtc(coverage.coverageEnd, env.COVERAGE_TERM_MONTHS),
        previousCoverageId: coverage.id,
        renewalAcceptedAt: new Date(acceptedAt),
      },
      {
        type: 'coverage.renewal.completed',
        memberId: coverage.memberId,
        productId: coverage.productId,
        agentId: coverage.agentId,
        totalPremiumPaise: coverage.premium.totalPremiumPaise,
      },
    )
    return { ok: true, coverage: toCoverageResponse(renewed), replayed: false }
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      const byKey = await coverageRepository.findCoverageByIdempotencyKey(
        principal.subject,
        idempotencyKey,
      )
      if (byKey) return { ok: true, coverage: toCoverageResponse(byKey), replayed: true }
      return { ok: false, reason: 'NOT_RENEWABLE' }
    }
    if (error instanceof Error && error.message.includes('not renewable')) {
      return { ok: false, reason: 'NOT_RENEWABLE' }
    }
    throw error
  }
}

export type CancelResult =
  | { ok: true; coverage: Coverage }
  | {
      ok: false
      reason:
        | 'FORBIDDEN'
        | 'NOT_FOUND'
        | 'NOT_CANCELLABLE'
        | 'OPEN_INTAKE'
        | 'DOWNSTREAM_UNAVAILABLE'
    }

export type ReinstateResult =
  | { ok: true; coverage: Coverage }
  | {
      ok: false
      reason: 'FORBIDDEN' | 'NOT_FOUND' | 'NOT_CANCELLABLE' | 'REINSTATEMENT_WINDOW_CLOSED'
    }

async function loadOwnedCoverage(principal: Principal, coverageId: string) {
  const coverage = await coverageRepository.findCoverageById(coverageId)
  if (!coverage || !canViewCoverage(principal, coverage)) return { coverage: undefined }
  if (coverage.userId !== principal.subject) return { coverage, forbidden: true as const }
  return { coverage }
}

export async function cancelCoverage(
  principal: Principal,
  accessToken: string,
  coverageId: string,
  input: { reason?: string | undefined },
): Promise<CancelResult> {
  if (!hasAnyRole(principal, RENEW_ROLES)) return { ok: false, reason: 'FORBIDDEN' }

  const { coverage, forbidden } = await loadOwnedCoverage(principal, coverageId)
  if (!coverage) return { ok: false, reason: 'NOT_FOUND' }
  if (forbidden) return { ok: false, reason: 'FORBIDDEN' }

  const now = new Date()
  if (coverage.status !== 'ACTIVE' || coverage.coverageEnd.getTime() <= now.getTime()) {
    return { ok: false, reason: 'NOT_CANCELLABLE' }
  }

  let openIntake
  try {
    openIntake = await claimsIntake.getOpenIntake(accessToken, coverage.id)
  } catch (error) {
    if (error instanceof DownstreamError) return { ok: false, reason: 'DOWNSTREAM_UNAVAILABLE' }
    throw error
  }
  if (openIntake && openIntake.openClaims + openIntake.openPriorAuthorizations > 0) {
    return { ok: false, reason: 'OPEN_INTAKE' }
  }

  const updated = await coverageRepository.transitionCoverageStatus(
    coverage.id,
    ['ACTIVE'],
    'CANCELLED',
    { cancelledAt: now, cancellationReason: input.reason ?? null },
    {
      type: 'coverage.policy.cancelled',
      memberId: coverage.memberId,
      productId: coverage.productId,
      agentId: coverage.agentId,
      totalPremiumPaise: coverage.premium.totalPremiumPaise,
    },
  )
  if (!updated) return { ok: false, reason: 'NOT_CANCELLABLE' }
  return { ok: true, coverage: toCoverageResponse(updated) }
}

export async function reinstateCoverage(
  principal: Principal,
  coverageId: string,
  input: { reason?: string | undefined },
): Promise<ReinstateResult> {
  if (!hasAnyRole(principal, RENEW_ROLES)) return { ok: false, reason: 'FORBIDDEN' }

  const { coverage, forbidden } = await loadOwnedCoverage(principal, coverageId)
  if (!coverage) return { ok: false, reason: 'NOT_FOUND' }
  if (forbidden) return { ok: false, reason: 'FORBIDDEN' }

  const now = new Date()
  if (coverage.status !== 'CANCELLED') return { ok: false, reason: 'NOT_CANCELLABLE' }
  if (coverage.coverageEnd.getTime() <= now.getTime()) {
    return { ok: false, reason: 'REINSTATEMENT_WINDOW_CLOSED' }
  }
  const reinstatementDeadline =
    (coverage.cancelledAt?.getTime() ?? 0) + env.RENEWAL_GRACE_DAYS * DAY_MS
  if (!coverage.cancelledAt || now.getTime() > reinstatementDeadline) {
    return { ok: false, reason: 'REINSTATEMENT_WINDOW_CLOSED' }
  }

  const updated = await coverageRepository.transitionCoverageStatus(
    coverage.id,
    ['CANCELLED'],
    'ACTIVE',
    { cancelledAt: null, cancellationReason: null },
    {
      type: 'coverage.policy.reinstated',
      memberId: coverage.memberId,
      productId: coverage.productId,
      agentId: coverage.agentId,
      totalPremiumPaise: coverage.premium.totalPremiumPaise,
    },
  )
  if (!updated) return { ok: false, reason: 'NOT_CANCELLABLE' }
  return { ok: true, coverage: toCoverageResponse(updated) }
}

export async function scheduleRenewalNotices(now = new Date()): Promise<number> {
  const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const noticeHorizon = new Date(todayUtc.getTime() + RENEWAL_NOTICE_DAYS[2] * DAY_MS)
  const coverages = await coverageRepository.listCoveragesEndingBetween(todayUtc, noticeHorizon)
  let created = 0

  for (const coverage of coverages) {
    const coverageEndUtc = Date.UTC(
      coverage.coverageEnd.getUTCFullYear(),
      coverage.coverageEnd.getUTCMonth(),
      coverage.coverageEnd.getUTCDate(),
    )
    const daysUntilRenewal = Math.round((coverageEndUtc - todayUtc.getTime()) / DAY_MS)
    if (daysUntilRenewal <= 0) continue

    const daysBeforeRenewal = RENEWAL_NOTICE_DAYS.find(
      (threshold) => daysUntilRenewal <= threshold,
    )
    if (!daysBeforeRenewal) continue

    const renewalDate = toIsoDate(coverage.coverageEnd)
    const wasCreated = await coverageRepository.createRenewalNoticeWithOutbox(
      {
        userId: coverage.userId,
        coverageId: coverage.id,
        message: `Your health coverage is scheduled to end on ${renewalDate}. Review your renewal options.`,
        renewalDate: coverage.coverageEnd,
        daysBeforeRenewal,
        createdAt: now,
      },
      {
        type: 'coverage.renewal.notice.created',
        memberId: coverage.memberId,
        productId: coverage.productId,
        daysBeforeRenewal,
      },
      coverage.id,
    )
    if (wasCreated) created += 1
  }

  return created
}

export async function listRenewalNotices(
  principal: Principal,
  unreadOnly: boolean,
): Promise<RenewalNotice[] | undefined> {
  if (!hasAnyRole(principal, SELF_ROLES)) return undefined
  const records = await coverageRepository.listRenewalNotices(principal.subject, unreadOnly, 100)
  return records.map(toRenewalNoticeResponse)
}

export async function markRenewalNoticeRead(
  principal: Principal,
  noticeId: string,
): Promise<RenewalNotice | undefined> {
  if (!hasAnyRole(principal, SELF_ROLES)) return undefined
  const record = await coverageRepository.markRenewalNoticeRead(
    principal.subject,
    noticeId,
    new Date(),
  )
  return record ? toRenewalNoticeResponse(record) : undefined
}

export async function listDueRenewals(
  principal: Principal,
  withinDays: number,
): Promise<Coverage[] | undefined> {
  if (!hasAnyRole(principal, STAFF_ROLES)) return undefined
  const now = new Date()
  const horizon = new Date(now.getTime() + withinDays * 24 * 60 * 60 * 1000)
  const records = await coverageRepository.listCoveragesEndingBetween(now, horizon)
  return records
    .filter((record) => effectiveStatus(record) === 'ACTIVE')
    .map(toCoverageResponse)
}
