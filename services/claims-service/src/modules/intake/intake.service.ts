import type {
  AutoAdjudicationOutcome,
  Claim,
  ClaimCoveredMember,
  ClaimDecisionRequest,
  ClaimQuery,
  Coverage,
  CoverageClaimSummary,
  CoverageOpenIntake,
  CreateClaimRequest,
  CreatePriorAuthorizationRequest,
  Principal,
  PriorAuthorization,
  PriorAuthorizationDecisionRequest,
  PriorAuthorizationQuery,
  ReviewQueueResponse,
} from '@ehim/contracts'
import { env } from '../../config/env.ts'
import {
  intakeRepository,
  coverageGateway,
  productCatalog,
  providerDirectory,
} from './intake.container.ts'
import { DownstreamError } from './intake.downstream.ts'
import { evaluateClaimSignals } from './intake.signals.ts'
import { runAutoAdjudication } from './intake.adjudication.ts'
import { executeWorkflowRun } from '../workflows/workflows.engine.ts'
import { publishIntakeUpdate, type IntakeKind } from './intake.realtime.ts'
import { authorizeClaims } from '../../platform/abac.policies.ts'
import { logger } from '../../platform/logger.ts'
import type { ClaimRecord, ClaimSettlement, PriorAuthorizationRecord } from './intake.types.ts'

const SELF_ROLES = ['POLICYHOLDER'] as const
const BROAD_STAFF_ROLES = [
  'AGENT',
  'UNDERWRITER',
  'CLAIMS_ANALYST',
  'PLATFORM_ADMIN',
] as const
const DEFAULT_LIST_LIMIT = 50

function hasAnyRole(principal: Principal, roles: readonly string[]) {
  return principal.roles.some((role) => roles.includes(role))
}

/** * Maps an ABAC decision to the legacy review failure reason. The policy
 * rule id distinguishes a missing reviewer role (FORBIDDEN) from the
 * separation-of-duties deny (SEPARATION_OF_DUTIES).
 */
function reviewDenial(decision: { allowed: boolean; ruleId?: string | undefined }) {
  if (decision.allowed) return null
  return decision.ruleId === 'claims.review.separation-of-duties'
    ? ('SEPARATION_OF_DUTIES' as const)
    : ('FORBIDDEN' as const)
}

/** * Checks if the principal has only self-viewer roles and does not have any broad staff roles or provider staff role.
 * @param principal - The principal object containing user information and roles.
 * @returns True if the principal is a self-only viewer, false otherwise.
 */
function isSelfOnlyViewer(principal: Principal) {
  return hasAnyRole(principal, SELF_ROLES) && !hasAnyRole(principal, BROAD_STAFF_ROLES) &&
    !principal.roles.includes('PROVIDER_STAFF')
}

/** * Checks if the principal is a provider-scoped viewer, meaning they have the 'PROVIDER_STAFF' role but do not have any broad staff roles.
 * @param principal - The principal object containing user information and roles.
 * @returns True if the principal is a provider-scoped viewer, false otherwise.
 */
function isProviderScopedViewer(principal: Principal) {
  return (
    principal.roles.includes('PROVIDER_STAFF') &&
    !hasAnyRole(principal, BROAD_STAFF_ROLES)
  )
}

function toIsoDate(date: Date) {
  return date.toISOString().slice(0, 10)
}

/** * Converts a PriorAuthorizationRecord to a PriorAuthorization response object.
 * @param record - The PriorAuthorizationRecord to convert.
 * @returns The converted PriorAuthorization object.
 */
function toPriorAuthorizationResponse(record: PriorAuthorizationRecord): PriorAuthorization {
  return {
    id: record.id,
    reference: record.reference,
    memberId: record.memberId,
    coverageId: record.coverageId,
    productId: record.productId,
    productName: record.productName,
    planVersionId: record.planVersionId,
    providerId: record.providerId,
    providerName: record.providerName,
    procedureCode: record.procedureCode,
    procedureDescription: record.procedureDescription,
    serviceDate: toIsoDate(record.serviceDate),
    requestedAmountPaise: record.requestedAmountPaise,
    approvedAmountPaise: record.approvedAmountPaise,
    coveredMember: record.coveredMember,
    status: record.status,
    statusHistory: record.statusHistory,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  }
}

/** * Converts a ClaimRecord to a Claim response object.
 * @param record - The ClaimRecord to convert.
 * @returns The converted Claim object.
 */
export function toClaimResponse(record: ClaimRecord): Claim {
  return {
    id: record.id,
    reference: record.reference,
    memberId: record.memberId,
    coverageId: record.coverageId,
    productId: record.productId,
    productName: record.productName,
    planVersionId: record.planVersionId,
    providerId: record.providerId,
    providerName: record.providerName,
    priorAuthorizationId: record.priorAuthorizationId,
    serviceDateFrom: toIsoDate(record.serviceDateFrom),
    serviceDateTo: record.serviceDateTo ? toIsoDate(record.serviceDateTo) : null,
    diagnosisCodes: record.diagnosisCodes,
    procedureCodes: record.procedureCodes,
    description: record.description,
    claimedAmountPaise: record.claimedAmountPaise,
    approvedAmountPaise: record.approvedAmountPaise,
    deductiblePaise: record.deductiblePaise,
    copayPaise: record.copayPaise,
    payableAmountPaise: record.payableAmountPaise,
    coveredMember: record.coveredMember,
    status: record.status,
    statusHistory: record.statusHistory,
    signals: record.signals,
    decisionSource: record.decisionSource,
    autoAdjudication: record.autoAdjudication,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  }
}

/** * Checks if the provided error is a duplicate key error (MongoDB error code 11000).
 * @param error - The error to check.
 * @returns True if the error is a duplicate key error, false otherwise.
 */
function isDuplicateKeyError(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: number }).code === 11000
  )
}

/** * Resolves the provider organization ID for a principal with the 'PROVIDER_STAFF' role.
 * @param principal - The principal object containing user information and roles.
 * @param accessToken - The access token for authentication.
 * @returns A promise resolving to the provider organization ID or undefined.
 */
async function resolveProviderOrgId(
  principal: Principal,
  accessToken: string,
): Promise<string | undefined> {
  if (!principal.roles.includes('PROVIDER_STAFF')) return undefined
  const provider = await providerDirectory.getMyProvider(accessToken)
  return provider?.id
}

/** * Checks if a principal can view a specific intake record based on their roles and the record's user and provider IDs.
 * @param principal - The principal object containing user information and roles.
 * @param record - The intake record to check.
 * @param providerOrgId - The provider organization ID.
 * @returns True if the principal can view the record, false otherwise.
 */
export function canViewIntakeRecord(
  principal: Principal,
  record: { userId: string; providerId: string | null },
  providerOrgId: string | undefined,
) {
  return authorizeClaims(principal, 'intake:view', {
    ownerUserId: record.userId,
    providerOrgId: record.providerId,
  }, { viewerProviderOrgId: providerOrgId }).allowed
}

type CoverageGate =
  | { ok: true; coverage: Coverage }
  | {
      ok: false
      reason:
        | 'COVERAGE_NOT_FOUND'
        | 'COVERAGE_NOT_ACTIVE'
        | 'SERVICE_DATE_OUT_OF_COVERAGE'
        | 'DOWNSTREAM_UNAVAILABLE'
    }

/** * Verifies the coverage for a specific service based on the provided coverage ID and service dates.
 * @param accessToken - The access token for authentication.
 * @param coverageId - The ID of the coverage to verify.
 * @param serviceDateFrom - The start date of the service.
 * @param serviceDateTo - The optional end date of the service.
 * @returns A promise resolving to a CoverageGate object indicating the verification result.
 */    
async function verifyCoverageForService(
  accessToken: string,
  coverageId: string,
  serviceDateFrom: string,
  serviceDateTo?: string | null,
): Promise<CoverageGate> {
  let coverage
  try {
    coverage = await coverageGateway.getCoverage(accessToken, coverageId)
  } catch (error) {
    if (error instanceof DownstreamError) return { ok: false, reason: 'DOWNSTREAM_UNAVAILABLE' }
    throw error
  }

  if (!coverage) return { ok: false, reason: 'COVERAGE_NOT_FOUND' }
  if (coverage.status !== 'ACTIVE') return { ok: false, reason: 'COVERAGE_NOT_ACTIVE' }

  const lastServiceDate = serviceDateTo ?? serviceDateFrom
  if (serviceDateFrom < coverage.coverageStart || lastServiceDate > coverage.coverageEnd) {
    return { ok: false, reason: 'SERVICE_DATE_OUT_OF_COVERAGE' }
  }

  return { ok: true, coverage }
}

type WaitingPeriodGate = 'OK' | 'WAITING_PERIOD_NOT_MET' | 'DOWNSTREAM_UNAVAILABLE'

const MAX_RENEWAL_CHAIN_HOPS = 10

/** * Resolves the start date that anchors the waiting period. Renewals create
 * a new coverage record contiguous with the previous term, so the anchor is
 * the earliest coverageStart found by walking the previousCoverageId chain —
 * the waiting period is served once per continuous coverage, not per term.
 */
async function resolveWaitingPeriodAnchor(
  accessToken: string,
  coverage: Coverage,
): Promise<string> {
  let anchor = coverage.coverageStart
  let previousId = coverage.previousCoverageId
  for (let hops = 0; previousId && hops < MAX_RENEWAL_CHAIN_HOPS; hops += 1) {
    const previous = await coverageGateway.getCoverage(accessToken, previousId)
    if (!previous) break
    anchor = previous.coverageStart
    previousId = previous.previousCoverageId
  }
  return anchor
}

/** * Checks whether the service date falls inside the plan's waiting period,
 * measured from the earliest coverage start in the renewal chain. Unresolvable
 * plan versions are treated as having no waiting period.
 */
async function checkWaitingPeriod(
  accessToken: string,
  coverage: Coverage,
  serviceDate: string,
): Promise<WaitingPeriodGate> {
  let version
  let anchor: string
  try {
    ;[version, anchor] = await Promise.all([
      productCatalog.getPlanVersion(accessToken, coverage.productId, coverage.planVersionId),
      resolveWaitingPeriodAnchor(accessToken, coverage),
    ])
  } catch (error) {
    if (error instanceof DownstreamError) return 'DOWNSTREAM_UNAVAILABLE'
    throw error
  }
  if (!version) return 'OK'

  const waitingDays = version.eligibilityRules.waitingPeriodDays
  if (waitingDays <= 0) return 'OK'

  const eligibleFrom = new Date(`${anchor}T00:00:00.000Z`)
  eligibleFrom.setUTCDate(eligibleFrom.getUTCDate() + waitingDays)
  if (serviceDate < toIsoDate(eligibleFrom)) return 'WAITING_PERIOD_NOT_MET'
  return 'OK'
}

/** * Resolves the provider ID for a principal with the 'PROVIDER_STAFF' role, ensuring that the requested provider ID matches the principal's provider organization.
 * @param principal - The principal object containing user information and roles.
 * @param accessToken - The access token for authentication.
 * @param requestedProviderId - The ID of the provider to resolve.
 * @returns A promise resolving to a result indicating the resolution outcome.
 */
async function resolveSubmitProviderId(
  principal: Principal,
  accessToken: string,
  requestedProviderId: string | undefined,
): Promise<
  | { ok: true; providerId: string | null }
  | { ok: false; reason: 'FORBIDDEN' | 'PROVIDER_ORG_NOT_FOUND' | 'DOWNSTREAM_UNAVAILABLE' }
> {
  if (!principal.roles.includes('PROVIDER_STAFF')) {
    return { ok: true, providerId: requestedProviderId ?? null }
  }

  let org
  try {
    org = await providerDirectory.getMyProvider(accessToken)
  } catch (error) {
    if (error instanceof DownstreamError) return { ok: false, reason: 'DOWNSTREAM_UNAVAILABLE' }
    throw error
  }
  if (!org) return { ok: false, reason: 'PROVIDER_ORG_NOT_FOUND' }
  if (requestedProviderId && requestedProviderId !== org.id) {
    return { ok: false, reason: 'FORBIDDEN' }
  }
  return { ok: true, providerId: org.id }
}

type CoveredMemberResolution =
  | { ok: true; coveredMember: ClaimCoveredMember | null }
  | { ok: false }

/** * Resolves which covered member a claim or prior authorization is for.
 * Defaults to the SELF member (or the first covered member) when the client
 * does not specify; rejects memberRefs that are not on the coverage.
 */
function resolveCoveredMember(
  coverage: Coverage,
  requested: { memberRef: string } | undefined,
): CoveredMemberResolution {
  const requestedMemberRef = requested?.memberRef
  const match = requestedMemberRef
    ? coverage.members.find((member) => member.memberRef === requestedMemberRef)
    : coverage.members.find((member) => member.relationship === 'SELF') ??
      coverage.members[0]
  if (requestedMemberRef && !match) return { ok: false }
  if (!match) return { ok: true, coveredMember: null }
  return {
    ok: true,
    coveredMember: {
      memberRef: match.memberRef,
      fullName: match.fullName,
      relationship: match.relationship,
    },
  }
}

/** * Resolves a human-readable product name for intake records. Prefers the
 * denormalized name carried on the coverage record; falls back to a live
 * product lookup for older coverages. Never blocks submission on lookup failure.
 */
async function resolveIntakeProductName(
  accessToken: string,
  coverage: Coverage,
): Promise<string | null> {
  if (coverage.productName) return coverage.productName
  if (!coverage.productId) return null
  try {
    const product = await productCatalog.getProduct(accessToken, coverage.productId)
    return product?.name ?? null
  } catch (error) {
    if (error instanceof DownstreamError) return null
    throw error
  }
}

/** * Resolves a human-readable provider name for intake records. Never blocks
 * submission on lookup failure.
 */
async function resolveIntakeProviderName(
  accessToken: string,
  providerId: string | null,
): Promise<string | null> {
  if (!providerId) return null
  try {
    const provider = await providerDirectory.getProvider(accessToken, providerId)
    return provider?.name ?? null
  } catch (error) {
    if (error instanceof DownstreamError) return null
    throw error
  }
}

type SubmitPriorAuthorizationResult =
  | { ok: true; priorAuthorization: PriorAuthorization; replayed: boolean }
  | {
      ok: false
      reason:
        | 'FORBIDDEN'
        | 'PROVIDER_ORG_NOT_FOUND'
        | 'COVERAGE_NOT_FOUND'
        | 'COVERAGE_NOT_ACTIVE'
        | 'SERVICE_DATE_OUT_OF_COVERAGE'
        | 'WAITING_PERIOD_NOT_MET'
        | 'INVALID_COVERED_MEMBER'
        | 'DUPLICATE_SUBMISSION'
        | 'DOWNSTREAM_UNAVAILABLE'
    }

/** * Submits a prior authorization request, performing necessary checks and validations.
 * @param principal - The principal object containing user information and roles.
 * @param accessToken - The access token for authentication.
 * @param idempotencyKey - The idempotency key for the request.
 * @param input - The input data for creating the prior authorization request.
 * @returns A promise resolving to a result indicating the submission outcome.
 */
export async function submitPriorAuthorization(
  principal: Principal,
  accessToken: string,
  idempotencyKey: string,
  input: CreatePriorAuthorizationRequest,
): Promise<SubmitPriorAuthorizationResult> {
  if (!authorizeClaims(principal, 'intake:submit').allowed) {
    return { ok: false, reason: 'FORBIDDEN' }
  }

  const provider = await resolveSubmitProviderId(principal, accessToken, input.providerId)
  if (!provider.ok) return provider

  const gate = await verifyCoverageForService(
    accessToken,
    input.coverageId,
    input.serviceDate,
  )
  if (!gate.ok) return gate

  const waitingPeriod = await checkWaitingPeriod(accessToken, gate.coverage, input.serviceDate)
  if (waitingPeriod !== 'OK') return { ok: false, reason: waitingPeriod }

  const covered = resolveCoveredMember(gate.coverage, input.coveredMember)
  if (!covered.ok) return { ok: false, reason: 'INVALID_COVERED_MEMBER' }

  const replayed = await intakeRepository.findPriorAuthorizationByIdempotencyKey(
    principal.subject,
    idempotencyKey,
  )
  if (replayed) {
    return {
      ok: true,
      priorAuthorization: toPriorAuthorizationResponse(replayed),
      replayed: true,
    }
  }

  const duplicate = await intakeRepository.findOpenPriorAuthorizationDuplicate(
    gate.coverage.memberId,
    gate.coverage.id,
    input.procedureCode,
    new Date(`${input.serviceDate}T00:00:00.000Z`),
  )
  if (duplicate) return { ok: false, reason: 'DUPLICATE_SUBMISSION' }

  const [productName, providerName] = await Promise.all([
    resolveIntakeProductName(accessToken, gate.coverage),
    resolveIntakeProviderName(accessToken, provider.providerId),
  ])

  try {
    const created = await intakeRepository.createPriorAuthorizationWithOutbox(
      {
        memberId: gate.coverage.memberId,
        coverageId: gate.coverage.id,
        productId: gate.coverage.productId,
        productName,
        providerName,
        planVersionId: gate.coverage.planVersionId,
        userId: principal.subject,
        providerId: provider.providerId,
        procedureCode: input.procedureCode,
        procedureDescription: input.procedureDescription ?? null,
        serviceDate: new Date(`${input.serviceDate}T00:00:00.000Z`),
        requestedAmountPaise: input.requestedAmountPaise ?? null,
        coveredMember: covered.coveredMember,
        idempotencyKey,
      },
      {
        type: 'claims.prior_authorization.submitted',
        memberId: gate.coverage.memberId,
        coverageId: gate.coverage.id,
        status: 'SUBMITTED',
        requestedAmountPaise: input.requestedAmountPaise ?? undefined,
      },
    )
    publishIntakeUpdate(
      'priorAuthorization',
      created.id,
      toPriorAuthorizationResponse(created),
    )
    return {
      ok: true,
      priorAuthorization: toPriorAuthorizationResponse(created),
      replayed: false,
    }
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      const byKey = await intakeRepository.findPriorAuthorizationByIdempotencyKey(
        principal.subject,
        idempotencyKey,
      )
      if (byKey) {
        return {
          ok: true,
          priorAuthorization: toPriorAuthorizationResponse(byKey),
          replayed: true,
        }
      }
      return { ok: false, reason: 'DUPLICATE_SUBMISSION' }
    }
    throw error
  }
}

type RegisterClaimResult =
  | { ok: true; claim: Claim; replayed: boolean }
  | {
      ok: false
      reason:
        | 'FORBIDDEN'
        | 'PROVIDER_ORG_NOT_FOUND'
        | 'COVERAGE_NOT_FOUND'
        | 'COVERAGE_NOT_ACTIVE'
        | 'SERVICE_DATE_OUT_OF_COVERAGE'
        | 'WAITING_PERIOD_NOT_MET'
        | 'INVALID_DATE_RANGE'
        | 'PRIOR_AUTHORIZATION_NOT_FOUND'
        | 'PRIOR_AUTHORIZATION_MISMATCH'
        | 'INVALID_COVERED_MEMBER'
        | 'DUPLICATE_SUBMISSION'
        | 'DOWNSTREAM_UNAVAILABLE'
    }

/** * Submits a claim request, performing necessary checks and validations.
 * @param principal - The principal object containing user information and roles.
 * @param accessToken - The access token for authentication.
 * @param idempotencyKey - The idempotency key for the request.
 * @param input - The input data for creating the claim request.
 * @returns A promise resolving to a result indicating the submission outcome.
 */
export async function registerClaim(
  principal: Principal,
  accessToken: string,
  idempotencyKey: string,
  input: CreateClaimRequest,
): Promise<RegisterClaimResult> {
  if (!authorizeClaims(principal, 'intake:submit').allowed) {
    return { ok: false, reason: 'FORBIDDEN' }
  }

  if (input.serviceDateTo && input.serviceDateTo < input.serviceDateFrom) {
    return { ok: false, reason: 'INVALID_DATE_RANGE' }
  }

  const provider = await resolveSubmitProviderId(principal, accessToken, input.providerId)
  if (!provider.ok) return provider

  const gate = await verifyCoverageForService(
    accessToken,
    input.coverageId,
    input.serviceDateFrom,
    input.serviceDateTo,
  )
  if (!gate.ok) return gate

  const waitingPeriod = await checkWaitingPeriod(accessToken, gate.coverage, input.serviceDateFrom)
  if (waitingPeriod !== 'OK') return { ok: false, reason: waitingPeriod }

  const covered = resolveCoveredMember(gate.coverage, input.coveredMember)
  if (!covered.ok) return { ok: false, reason: 'INVALID_COVERED_MEMBER' }
  const coveredMember = covered.coveredMember

  if (input.priorAuthorizationId) {
    const priorAuthorization = await intakeRepository.findPriorAuthorizationById(
      input.priorAuthorizationId,
    )
    if (!priorAuthorization) return { ok: false, reason: 'PRIOR_AUTHORIZATION_NOT_FOUND' }
    if (
      priorAuthorization.memberId !== gate.coverage.memberId ||
      priorAuthorization.coverageId !== gate.coverage.id
    ) {
      return { ok: false, reason: 'PRIOR_AUTHORIZATION_MISMATCH' }
    }
  }

  const replayed = await intakeRepository.findClaimByIdempotencyKey(
    principal.subject,
    idempotencyKey,
  )
  if (replayed) return { ok: true, claim: toClaimResponse(replayed), replayed: true }

  const duplicate = await intakeRepository.findDuplicateClaim(
    gate.coverage.memberId,
    gate.coverage.id,
    new Date(`${input.serviceDateFrom}T00:00:00.000Z`),
    input.serviceDateTo ? new Date(`${input.serviceDateTo}T00:00:00.000Z`) : null,
    input.claimedAmountPaise,
  )
  if (duplicate) return { ok: false, reason: 'DUPLICATE_SUBMISSION' }

  const serviceDateFrom = new Date(`${input.serviceDateFrom}T00:00:00.000Z`)
  const serviceDateTo = input.serviceDateTo
    ? new Date(`${input.serviceDateTo}T00:00:00.000Z`)
    : null
  const signals = await evaluateClaimSignals({
    memberId: gate.coverage.memberId,
    coverageId: gate.coverage.id,
    priorAuthorizationId: input.priorAuthorizationId ?? null,
    serviceDateFrom,
    serviceDateTo,
    claimedAmountPaise: input.claimedAmountPaise,
    diagnosisCodes: input.diagnosisCodes ?? [],
    procedureCodes: input.procedureCodes ?? [],
    description: input.description ?? null,
  })

  const [productName, providerName] = await Promise.all([
    resolveIntakeProductName(accessToken, gate.coverage),
    resolveIntakeProviderName(accessToken, provider.providerId),
  ])

  try {
    const created = await intakeRepository.createClaimWithOutbox(
      {
        memberId: gate.coverage.memberId,
        coverageId: gate.coverage.id,
        productId: gate.coverage.productId,
        productName,
        providerName,
        planVersionId: gate.coverage.planVersionId,
        userId: principal.subject,
        providerId: provider.providerId,
        priorAuthorizationId: input.priorAuthorizationId ?? null,
        serviceDateFrom,
        serviceDateTo,
        diagnosisCodes: input.diagnosisCodes ?? [],
        procedureCodes: input.procedureCodes ?? [],
        description: input.description ?? null,
        claimedAmountPaise: input.claimedAmountPaise,
        coveredMember,
        signals,
        idempotencyKey,
      },
      {
        type: 'claims.claim.received',
        memberId: gate.coverage.memberId,
        coverageId: gate.coverage.id,
        status: 'RECEIVED',
        claimedAmountPaise: input.claimedAmountPaise,
      },
    )
    publishIntakeUpdate('claim', created.id, toClaimResponse(created))
    if (env.CLAIMS_WORKFLOW_ENGINE_ENABLED) {
      void autoRunClaimWorkflow(created.id, accessToken)
    } else if (env.CLAIMS_AUTO_ADJUDICATION_ENABLED) {
      void autoAdjudicateNewClaim(created.id, accessToken)
    }
    return { ok: true, claim: toClaimResponse(created), replayed: false }
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      const byKey = await intakeRepository.findClaimByIdempotencyKey(
        principal.subject,
        idempotencyKey,
      )
      if (byKey) return { ok: true, claim: toClaimResponse(byKey), replayed: true }
      return { ok: false, reason: 'DUPLICATE_SUBMISSION' }
    }
    throw error
  }
}

/** * Resolves the provider organization ID for a principal, considering their roles and access token.
 * @param principal - The principal object containing user information and roles.
 * @param accessToken - The access token for authentication.
 * @returns A promise resolving to the provider organization ID or undefined.
 */
export async function resolveViewerProviderOrgId(
  principal: Principal,
  accessToken: string,
): Promise<string | undefined> {
  if (isSelfOnlyViewer(principal) || hasAnyRole(principal, BROAD_STAFF_ROLES)) {
    return undefined
  }
  try {
    return await resolveProviderOrgId(principal, accessToken)
  } catch (error) {
    if (error instanceof DownstreamError) return undefined
    throw error
  }
}

/** * Retrieves a prior authorization record by ID, ensuring the principal has permission to view it.
 * @param principal - The principal object containing user information and roles.
 * @param accessToken - The access token for authentication.
 * @param id - The ID of the prior authorization record to retrieve.
 * @returns A promise resolving to the prior authorization record or undefined.
 */
export async function getPriorAuthorization(
  principal: Principal,
  accessToken: string,
  id: string,
): Promise<PriorAuthorization | undefined> {
  const record = await intakeRepository.findPriorAuthorizationById(id)
  if (!record) return undefined
  const providerOrgId = await resolveViewerProviderOrgId(principal, accessToken)
  if (!canViewIntakeRecord(principal, record, providerOrgId)) return undefined
  return toPriorAuthorizationResponse(record)
}

/** * Lists prior authorization records based on the provided query, considering the principal's roles and access token.
 * @param principal - The principal object containing user information and roles.
 * @param accessToken - The access token for authentication.
 * @param query - The query parameters for filtering prior authorization records.
 * @returns A promise resolving to an array of prior authorization records.
 */
export async function listPriorAuthorizations(
  principal: Principal,
  accessToken: string,
  query: PriorAuthorizationQuery,
): Promise<PriorAuthorization[]> {
  const limit = query.limit ?? DEFAULT_LIST_LIMIT

  if (isSelfOnlyViewer(principal)) {
    const records = await intakeRepository.listPriorAuthorizations({
      userId: principal.subject,
      memberId: query.memberId,
      status: query.status,
      limit,
    })
    return records.map(toPriorAuthorizationResponse)
  }

  if (isProviderScopedViewer(principal)) {
    const providerOrgId = await resolveViewerProviderOrgId(principal, accessToken)
    if (!providerOrgId) return []
    const records = await intakeRepository.listPriorAuthorizations({
      providerId: providerOrgId,
      memberId: query.memberId,
      status: query.status,
      limit,
    })
    return records.map(toPriorAuthorizationResponse)
  }

  const records = await intakeRepository.listPriorAuthorizations({
    memberId: query.memberId,
    providerId: query.providerId,
    status: query.status,
    limit,
  })
  return records.map(toPriorAuthorizationResponse)
}

/** * Retrieves a claim record by ID, ensuring the principal has permission to view it.
 * @param principal - The principal object containing user information and roles.
 * @param accessToken - The access token for authentication.
 * @param id - The ID of the claim record to retrieve.
 * @returns A promise resolving to the claim record or undefined.
 */
export async function getClaim(
  principal: Principal,
  accessToken: string,
  id: string,
): Promise<Claim | undefined> {
  const record = await intakeRepository.findClaimById(id)
  if (!record) return undefined
  const providerOrgId = await resolveViewerProviderOrgId(principal, accessToken)
  if (!canViewIntakeRecord(principal, record, providerOrgId)) return undefined
  return toClaimResponse(record)
}

/** * Lists claim records based on the provided query, considering the principal's roles and access token.
 * @param principal - The principal object containing user information and roles.
 * @param accessToken - The access token for authentication.
 * @param query - The query parameters for filtering claim records.
 * @returns A promise resolving to an array of claim records.
 */
export async function listClaims(
  principal: Principal,
  accessToken: string,
  query: ClaimQuery,
): Promise<Claim[]> {
  const limit = query.limit ?? DEFAULT_LIST_LIMIT

  if (isSelfOnlyViewer(principal)) {
    const records = await intakeRepository.listClaims({
      userId: principal.subject,
      memberId: query.memberId,
      status: query.status,
      limit,
    })
    return records.map(toClaimResponse)
  }

  if (isProviderScopedViewer(principal)) {
    const providerOrgId = await resolveViewerProviderOrgId(principal, accessToken)
    if (!providerOrgId) return []
    const records = await intakeRepository.listClaims({
      providerId: providerOrgId,
      memberId: query.memberId,
      status: query.status,
      limit,
    })
    return records.map(toClaimResponse)
  }

  const records = await intakeRepository.listClaims({
    memberId: query.memberId,
    providerId: query.providerId,
    status: query.status,
    limit,
  })
  return records.map(toClaimResponse)
}

type ReviewCheckFailure =
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'INVALID_STATE'
  | 'SEPARATION_OF_DUTIES'
  | 'INVALID_APPROVED_AMOUNT'
  | 'APPROVED_AMOUNT_EXCEEDS_REQUEST'
  | 'APPROVAL_LIMIT_EXCEEDED'
  | 'EXCEEDS_SUM_INSURED'
  | 'DOWNSTREAM_UNAVAILABLE'

type AmountCheckFailure =
  | 'APPROVAL_LIMIT_EXCEEDED'
  | 'EXCEEDS_SUM_INSURED'
  | 'DOWNSTREAM_UNAVAILABLE'

/** * Checks if the approved amount exceeds the limits based on the principal's roles and the product's sum insured.
 * @param principal - The principal object containing user information and roles.
 * @param accessToken - The access token for authentication.
 * @param record - The intake record containing product and plan version IDs.
 * @param approvedAmountPaise - The approved amount in paise to check against the limits.
 * @returns A promise resolving to 'OK' if the approved amount is within limits, or an AmountCheckFailure indicating the reason for failure.
 */  
async function checkApprovedAmountLimits(
  principal: Principal,
  accessToken: string,
  record: { productId: string | null; planVersionId: string | null },
  approvedAmountPaise: number | null,
): Promise<'OK' | AmountCheckFailure> {
  if (approvedAmountPaise === null) return 'OK'

  if (
    !principal.roles.includes('PLATFORM_ADMIN') &&
    approvedAmountPaise > env.CLAIMS_APPROVAL_LIMIT_PAISE
  ) {
    return 'APPROVAL_LIMIT_EXCEEDED'
  }

  if (record.productId && record.planVersionId) {
    let version
    try {
      version = await productCatalog.getPlanVersion(
        accessToken,
        record.productId,
        record.planVersionId,
      )
    } catch (error) {
      if (error instanceof DownstreamError) return 'DOWNSTREAM_UNAVAILABLE'
      throw error
    }
    if (version && approvedAmountPaise > version.benefitRules.sumInsured * 100) {
      return 'EXCEEDS_SUM_INSURED'
    }
  }

  return 'OK'
}

type SettlementResult =
  | { ok: true; settlement: ClaimSettlement }
  | { ok: false; reason: AmountCheckFailure }

/** * Computes the plan-term payout split for an approved claim: the product
 * deductible is absorbed first, then the plan copay percentage applies to the
 * remainder. The payable amount is then checked against the remaining
 * aggregate sum insured for the coverage.
 */
async function resolveClaimSettlement(
  principal: Principal,
  accessToken: string,
  record: ClaimRecord,
  approvedAmountPaise: number,
): Promise<SettlementResult> {
  if (
    !principal.roles.includes('PLATFORM_ADMIN') &&
    approvedAmountPaise > env.CLAIMS_APPROVAL_LIMIT_PAISE
  ) {
    return { ok: false, reason: 'APPROVAL_LIMIT_EXCEEDED' }
  }

  const passthrough: ClaimSettlement = {
    deductiblePaise: 0,
    copayPaise: 0,
    payableAmountPaise: approvedAmountPaise,
  }
  if (!record.productId || !record.planVersionId) {
    return { ok: true, settlement: passthrough }
  }

  let version
  let product
  try {
    ;[version, product] = await Promise.all([
      productCatalog.getPlanVersion(accessToken, record.productId, record.planVersionId),
      productCatalog.getProduct(accessToken, record.productId),
    ])
  } catch (error) {
    if (error instanceof DownstreamError) return { ok: false, reason: 'DOWNSTREAM_UNAVAILABLE' }
    throw error
  }
  if (!version) return { ok: true, settlement: passthrough }

  const deductiblePaise = Math.min(
    (product?.deductible ?? 0) * 100,
    approvedAmountPaise,
  )
  const afterDeductible = approvedAmountPaise - deductiblePaise
  const copayPaise = Math.round(
    (afterDeductible * version.benefitRules.copayPercent) / 100,
  )
  const payableAmountPaise = afterDeductible - copayPaise

  const settled = await intakeRepository.sumCoveragePayout(record.coverageId, record.id)
  const remainingSumInsured = version.benefitRules.sumInsured * 100 - settled
  if (payableAmountPaise > remainingSumInsured) {
    return { ok: false, reason: 'EXCEEDS_SUM_INSURED' }
  }

  return {
    ok: true,
    settlement: { deductiblePaise, copayPaise, payableAmountPaise },
  }
}

type StartReviewResult =
  | { ok: true; record: PriorAuthorizationRecord | ClaimRecord }
  | { ok: false; reason: ReviewCheckFailure }

/** * Common function to start the review process for a prior authorization or claim record, performing necessary checks.
 * @param principal - The principal object containing user information and roles.
 * @param record - The intake record to start the review for.
 * @returns A promise resolving to a StartReviewResult indicating the outcome of the review initiation.
 */ 
async function startReviewCommon(
  principal: Principal,
  record: PriorAuthorizationRecord | ClaimRecord | undefined,
): Promise<StartReviewResult> {
  if (!record) return { ok: false, reason: 'NOT_FOUND' }
  const denial = reviewDenial(
    authorizeClaims(principal, 'intake:review-start', { ownerUserId: record.userId }),
  )
  if (denial) return { ok: false, reason: denial }
  return { ok: true, record }
}

/** * Starts the review process for a prior authorization record, transitioning its status to 'UNDER_REVIEW' and publishing an update.
 * @param principal - The principal object containing user information and roles.
 * @param id - The ID of the prior authorization record to start the review for.
 * @returns A promise resolving to a result indicating the outcome of the review initiation.
 */
export async function startPriorAuthorizationReview(
  principal: Principal,
  id: string,
): Promise<
  | { ok: true; priorAuthorization: PriorAuthorization }
  | { ok: false; reason: ReviewCheckFailure }
> {
  const record = await intakeRepository.findPriorAuthorizationById(id)
  const gate = await startReviewCommon(principal, record)
  if (!gate.ok) return gate

  const updated = await intakeRepository.transitionPriorAuthorization(
    id,
    ['SUBMITTED'],
    'UNDER_REVIEW',
    {
      status: 'UNDER_REVIEW',
      historyEntry: {
        status: 'UNDER_REVIEW',
        changedAt: new Date(),
        changedBy: principal.subject,
        note: 'Review started',
      },
    },
  )
  if (!updated) return { ok: false, reason: 'INVALID_STATE' }
  publishIntakeUpdate(
    'priorAuthorization',
    updated.id,
    toPriorAuthorizationResponse(updated),
  )
  return { ok: true, priorAuthorization: toPriorAuthorizationResponse(updated) }
}

/** * Starts the review process for a claim record, transitioning its status to 'UNDER_REVIEW' and publishing an update.
 * @param principal - The principal object containing user information and roles.
 * @param id - The ID of the claim record to start the review for.
 * @returns A promise resolving to a result indicating the outcome of the review initiation.
 */
export async function startClaimReview(
  principal: Principal,
  id: string,
): Promise<
  | { ok: true; claim: Claim }
  | { ok: false; reason: ReviewCheckFailure }
> {
  const record = await intakeRepository.findClaimById(id)
  const gate = await startReviewCommon(principal, record)
  if (!gate.ok) return gate

  const updated = await intakeRepository.transitionClaim(id, ['RECEIVED'], 'UNDER_REVIEW', {
    status: 'UNDER_REVIEW',
    historyEntry: {
      status: 'UNDER_REVIEW',
      changedAt: new Date(),
      changedBy: principal.subject,
      note: 'Review started',
    },
  })
  if (!updated) return { ok: false, reason: 'INVALID_STATE' }
  publishIntakeUpdate('claim', updated.id, toClaimResponse(updated))
  return { ok: true, claim: toClaimResponse(updated) }
}

type DecidePriorAuthorizationResult =
  | { ok: true; priorAuthorization: PriorAuthorization }
  | { ok: false; reason: ReviewCheckFailure }

/** * Decides the outcome of a prior authorization review, transitioning its status based on the decision and publishing an update.
 * @param principal - The principal object containing user information and roles.
 * @param accessToken - The access token for authentication.
 * @param id - The ID of the prior authorization record to decide on.
 * @param input - The decision input containing the decision and rationale.
 * @returns A promise resolving to a DecidePriorAuthorizationResult indicating the outcome of the decision process.
 */
export async function decidePriorAuthorization(
  principal: Principal,
  accessToken: string,
  id: string,
  input: PriorAuthorizationDecisionRequest,
): Promise<DecidePriorAuthorizationResult> {
  if (!authorizeClaims(principal, 'intake:decide').allowed) {
    return { ok: false, reason: 'FORBIDDEN' }
  }

  const record = await intakeRepository.findPriorAuthorizationById(id)
  if (!record) return { ok: false, reason: 'NOT_FOUND' }
  const denial = reviewDenial(
    authorizeClaims(principal, 'intake:decide', { ownerUserId: record.userId }),
  )
  if (denial) return { ok: false, reason: denial }
  if (record.status !== 'UNDER_REVIEW') return { ok: false, reason: 'INVALID_STATE' }

  let approvedAmountPaise: number | null = null
  if (input.decision === 'APPROVED') {
    approvedAmountPaise = input.approvedAmountPaise ?? record.requestedAmountPaise
    if (
      approvedAmountPaise !== null &&
      record.requestedAmountPaise !== null &&
      approvedAmountPaise > record.requestedAmountPaise
    ) {
      return { ok: false, reason: 'APPROVED_AMOUNT_EXCEEDS_REQUEST' }
    }
  }

  const limits = await checkApprovedAmountLimits(
    principal,
    accessToken,
    record,
    approvedAmountPaise,
  )
  if (limits !== 'OK') return { ok: false, reason: limits }

  const updated = await intakeRepository.transitionPriorAuthorization(
    id,
    ['UNDER_REVIEW'],
    input.decision,
    {
      status: input.decision,
      approvedAmountPaise,
      historyEntry: {
        status: input.decision,
        changedAt: new Date(),
        changedBy: principal.subject,
        note: input.rationale,
      },
      event: {
        type: 'claims.prior_authorization.decided',
        memberId: record.memberId,
        coverageId: record.coverageId,
        status: input.decision,
        approvedAmountPaise: approvedAmountPaise ?? undefined,
      },
    },
  )
  if (!updated) return { ok: false, reason: 'INVALID_STATE' }
  publishIntakeUpdate(
    'priorAuthorization',
    updated.id,
    toPriorAuthorizationResponse(updated),
  )
  return { ok: true, priorAuthorization: toPriorAuthorizationResponse(updated) }
}

type DecideClaimResult =
  | { ok: true; claim: Claim }
  | { ok: false; reason: ReviewCheckFailure }

/** * Decides the outcome of a claim review, transitioning its status based on the decision and publishing an update.
 * @param principal - The principal object containing user information and roles.
 * @param accessToken - The access token for authentication.
 * @param id - The ID of the claim record to decide on.
 * @param input - The decision input containing the decision and rationale.
 * @returns A promise resolving to a DecideClaimResult indicating the outcome of the decision process.
 */
export async function decideClaim(
  principal: Principal,
  accessToken: string,
  id: string,
  input: ClaimDecisionRequest,
): Promise<DecideClaimResult> {
  if (!authorizeClaims(principal, 'intake:decide').allowed) {
    return { ok: false, reason: 'FORBIDDEN' }
  }

  const record = await intakeRepository.findClaimById(id)
  if (!record) return { ok: false, reason: 'NOT_FOUND' }
  const denial = reviewDenial(
    authorizeClaims(principal, 'intake:decide', { ownerUserId: record.userId }),
  )
  if (denial) return { ok: false, reason: denial }
  if (record.status !== 'UNDER_REVIEW') return { ok: false, reason: 'INVALID_STATE' }

  let approvedAmountPaise: number | null = null
  let status: Claim['status'] = input.decision
  if (input.decision === 'APPROVED') {
    if (input.approvedAmountPaise !== undefined && input.approvedAmountPaise !== record.claimedAmountPaise) {
      return { ok: false, reason: 'INVALID_APPROVED_AMOUNT' }
    }
    approvedAmountPaise = record.claimedAmountPaise
  } else if (input.decision === 'PARTIALLY_APPROVED') {
    if (input.approvedAmountPaise === undefined) {
      return { ok: false, reason: 'INVALID_APPROVED_AMOUNT' }
    }
    if (input.approvedAmountPaise >= record.claimedAmountPaise) {
      return { ok: false, reason: 'INVALID_APPROVED_AMOUNT' }
    }
    approvedAmountPaise = input.approvedAmountPaise
  } else {
    status = 'DENIED'
  }

  let settlement: ClaimSettlement | null = null
  if (approvedAmountPaise !== null) {
    const resolved = await resolveClaimSettlement(
      principal,
      accessToken,
      record,
      approvedAmountPaise,
    )
    if (!resolved.ok) return { ok: false, reason: resolved.reason }
    settlement = resolved.settlement
  }

  const updated = await intakeRepository.transitionClaim(id, ['UNDER_REVIEW'], status, {
    status,
    approvedAmountPaise,
    settlement,
    decisionSource: 'HUMAN',
    historyEntry: {
      status,
      changedAt: new Date(),
      changedBy: principal.subject,
      note: input.rationale,
    },
    event: {
      type: 'claims.claim.decided',
      memberId: record.memberId,
      coverageId: record.coverageId,
      status,
      approvedAmountPaise: approvedAmountPaise ?? undefined,
      payableAmountPaise: settlement?.payableAmountPaise ?? undefined,
    },
  })
  if (!updated) return { ok: false, reason: 'INVALID_STATE' }
  publishIntakeUpdate('claim', updated.id, toClaimResponse(updated))
  return { ok: true, claim: toClaimResponse(updated) }
}

/** * Loads an intake record (either a claim or prior authorization) by ID, ensuring the principal has permission to view it.
 * @param kind - The kind of intake record ('claim' or 'priorAuthorization').
 * @param id - The ID of the intake record to load.
 * @param principal - The principal object containing user information and roles.
 * @param accessToken - The access token for authentication.
 * @returns A promise resolving to the intake record or undefined if not found or not authorized.
 */
export async function loadAuthorizedIntakeRecord(
  kind: IntakeKind,
  id: string,
  principal: Principal,
  accessToken: string,
): Promise<Claim | PriorAuthorization | undefined> {
  if (kind === 'claim') {
    const record = await intakeRepository.findClaimById(id)
    if (!record) return undefined
    const providerOrgId = await resolveViewerProviderOrgId(principal, accessToken)
    if (!canViewIntakeRecord(principal, record, providerOrgId)) return undefined
    return toClaimResponse(record)
  }

  const record = await intakeRepository.findPriorAuthorizationById(id)
  if (!record) return undefined
  const providerOrgId = await resolveViewerProviderOrgId(principal, accessToken)
  if (!canViewIntakeRecord(principal, record, providerOrgId)) return undefined
  return toPriorAuthorizationResponse(record)
}

type CoverageClaimSummaryResult =
  | { ok: true; summary: CoverageClaimSummary }
  | { ok: false; reason: 'FORBIDDEN' | 'NOT_FOUND' | 'DOWNSTREAM_UNAVAILABLE' }

/** * Returns the plan terms and claims position for a coverage so members and
 * staff can see sum insured, amounts already settled, and the remaining
 * aggregate before filing a claim. Self-only viewers may only read their own
 * coverage; broad staff roles may read any.
 */
export async function getCoverageClaimSummary(
  principal: Principal,
  accessToken: string,
  coverageId: string,
): Promise<CoverageClaimSummaryResult> {
  if (!authorizeClaims(principal, 'intake:coverage-read').allowed) {
    return { ok: false, reason: 'FORBIDDEN' }
  }

  let coverage: Coverage | undefined
  try {
    coverage = await coverageGateway.getCoverage(accessToken, coverageId)
  } catch (error) {
    if (error instanceof DownstreamError) return { ok: false, reason: 'DOWNSTREAM_UNAVAILABLE' }
    throw error
  }
  if (!coverage) return { ok: false, reason: 'NOT_FOUND' }
  const readDecision = authorizeClaims(principal, 'intake:coverage-read', {
    ownerUserId: coverage.userId,
  })
  if (!readDecision.allowed) return { ok: false, reason: 'NOT_FOUND' }

  let version
  let product
  try {
    ;[version, product] = await Promise.all([
      productCatalog.getPlanVersion(accessToken, coverage.productId, coverage.planVersionId),
      productCatalog.getProduct(accessToken, coverage.productId),
    ])
  } catch (error) {
    if (error instanceof DownstreamError) return { ok: false, reason: 'DOWNSTREAM_UNAVAILABLE' }
    throw error
  }

  const settled = await intakeRepository.sumCoveragePayout(coverageId, '')
  const sumInsuredPaise = version ? version.benefitRules.sumInsured * 100 : null
  const waitingPeriodDays = version?.eligibilityRules.waitingPeriodDays ?? 0

  let claimsEligibleFrom: string | null = null
  if (waitingPeriodDays > 0) {
    try {
      const anchor = await resolveWaitingPeriodAnchor(accessToken, coverage)
      const eligibleFrom = new Date(`${anchor}T00:00:00.000Z`)
      eligibleFrom.setUTCDate(eligibleFrom.getUTCDate() + waitingPeriodDays)
      claimsEligibleFrom = toIsoDate(eligibleFrom)
    } catch (error) {
      if (error instanceof DownstreamError) return { ok: false, reason: 'DOWNSTREAM_UNAVAILABLE' }
      throw error
    }
  }

  return {
    ok: true,
    summary: {
      coverageId: coverage.id,
      productId: coverage.productId,
      planVersionId: coverage.planVersionId,
      planVersion: coverage.planVersion,
      coverageType: coverage.coverageType,
      status: coverage.status,
      coverageStart: coverage.coverageStart,
      coverageEnd: coverage.coverageEnd,
      sumInsuredPaise,
      settledPaise: settled,
      remainingSumInsuredPaise:
        sumInsuredPaise === null ? null : Math.max(0, sumInsuredPaise - settled),
      deductiblePaise: (product?.deductible ?? 0) * 100,
      copayPercent: version?.benefitRules.copayPercent ?? 0,
      waitingPeriodDays,
      claimsEligibleFrom,
      members: coverage.members,
    },
  }
}

type CoverageOpenIntakeResult =
  | { ok: true; intake: CoverageOpenIntake }
  | { ok: false; reason: 'FORBIDDEN' | 'NOT_FOUND' | 'DOWNSTREAM_UNAVAILABLE' }

/** * Counts claims and prior authorizations still in an open status for a
 * coverage. Coverage-service calls this before allowing policy cancellation;
 * self-only viewers may only read their own coverage.
 */
export async function getCoverageOpenIntake(
  principal: Principal,
  accessToken: string,
  coverageId: string,
): Promise<CoverageOpenIntakeResult> {
  if (!authorizeClaims(principal, 'intake:coverage-read').allowed) {
    return { ok: false, reason: 'FORBIDDEN' }
  }

  let coverage: Coverage | undefined
  try {
    coverage = await coverageGateway.getCoverage(accessToken, coverageId)
  } catch (error) {
    if (error instanceof DownstreamError) return { ok: false, reason: 'DOWNSTREAM_UNAVAILABLE' }
    throw error
  }
  if (!coverage) return { ok: false, reason: 'NOT_FOUND' }
  const readDecision = authorizeClaims(principal, 'intake:coverage-read', {
    ownerUserId: coverage.userId,
  })
  if (!readDecision.allowed) return { ok: false, reason: 'NOT_FOUND' }

  const counts = await intakeRepository.countOpenIntakeByCoverage(coverageId)
  return {
    ok: true,
    intake: {
      coverageId: coverage.id,
      openClaims: counts.claims,
      openPriorAuthorizations: counts.priorAuthorizations,
    },
  }
}

/** * Retrieves the review queue for a principal, including prior authorizations and claims that are under review.
 * @param principal - The principal object containing user information and roles.
 * @param limit - The maximum number of records to retrieve for each type (prior authorizations and claims).
 * @returns A promise resolving to a ReviewQueueResponse containing the prior authorizations and claims, or undefined if the principal does not have review roles.
 */
export async function getReviewQueue(
  principal: Principal,
  limit: number,
): Promise<ReviewQueueResponse | undefined> {
  if (!authorizeClaims(principal, 'intake:review-queue').allowed) return undefined

  const [priorAuthorizations, claims] = await Promise.all([
    intakeRepository.listPriorAuthorizations({
      statuses: ['SUBMITTED', 'UNDER_REVIEW'],
      limit,
    }),
    intakeRepository.listClaims({
      statuses: ['RECEIVED', 'UNDER_REVIEW'],
      limit,
    }),
  ])

  return {
    priorAuthorizations: priorAuthorizations.map(toPriorAuthorizationResponse),
    claims: claims.map(toClaimResponse),
  }
}

type AdjudicationCheckFailure =
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'INVALID_STATE'
  | 'SEPARATION_OF_DUTIES'
  | 'DOWNSTREAM_UNAVAILABLE'

type AdjudicateClaimResult =
  | {
      ok: true
      claim: Claim
      outcome: AutoAdjudicationOutcome
      reasons: string[]
      applied: boolean
    }
  | { ok: false; reason: AdjudicationCheckFailure }

/** * Runs the auto-adjudication engine for a single claim on behalf of a
 * reviewer (or as a dry run). The engine is deterministic: it approves,
 * partially approves, or escalates to human review — it never auto-denies.
 * The submitter cannot trigger adjudication on their own claim, mirroring
 * the separation-of-duties rule for manual decisions.
 */
export async function adjudicateClaim(
  principal: Principal,
  accessToken: string,
  claimId: string,
  options: { dryRun?: boolean | undefined } = {},
): Promise<AdjudicateClaimResult> {
  if (!authorizeClaims(principal, 'intake:adjudicate').allowed) {
    return { ok: false, reason: 'FORBIDDEN' }
  }

  const record = await intakeRepository.findClaimById(claimId)
  if (!record) return { ok: false, reason: 'NOT_FOUND' }
  const denial = reviewDenial(
    authorizeClaims(principal, 'intake:adjudicate', { ownerUserId: record.userId }),
  )
  if (denial) return { ok: false, reason: denial }

  const result = await runAutoAdjudication(record, accessToken, options)
  if (!result.ok) return result

  if (result.applied) {
    publishIntakeUpdate('claim', result.record.id, toClaimResponse(result.record))
  }
  return {
    ok: true,
    claim: toClaimResponse(result.record),
    outcome: result.evaluation.outcome,
    reasons: result.evaluation.reasons,
    applied: result.applied,
  }
}

type AdjudicateQueueResult =
  | { ok: true; claims: Claim[] }
  | { ok: false; reason: 'FORBIDDEN' | 'DOWNSTREAM_UNAVAILABLE' }

/** * Sweeps the RECEIVED claim queue through the auto-adjudication engine.
 * Claims that escalate remain in the review queue for examiners; approved
 * and partially approved claims are decided by the automation.
 */
export async function adjudicateReviewQueue(
  principal: Principal,
  accessToken: string,
  limit: number,
): Promise<AdjudicateQueueResult> {
  if (!authorizeClaims(principal, 'intake:adjudicate').allowed) {
    return { ok: false, reason: 'FORBIDDEN' }
  }

  const candidates = await intakeRepository.listClaims({
    statuses: ['RECEIVED'],
    limit,
  })

  const claims: Claim[] = []
  for (const record of candidates) {
    try {
      const result = await runAutoAdjudication(record, accessToken)
      if (!result.ok) {
        if (result.reason === 'DOWNSTREAM_UNAVAILABLE') {
          return { ok: false, reason: 'DOWNSTREAM_UNAVAILABLE' }
        }
        continue
      }
      if (result.applied) {
        publishIntakeUpdate('claim', result.record.id, toClaimResponse(result.record))
        claims.push(toClaimResponse(result.record))
      }
    } catch (error) {
      logger.warn({ err: error, claimId: record.id }, 'Auto-adjudication failed for claim')
    }
  }
  return { ok: true, claims }
}

/** * Fire-and-forget auto-adjudication triggered at claim registration when
 * CLAIMS_AUTO_ADJUDICATION_ENABLED is set. Failures are logged, never
 * surfaced to the submitter — the claim simply remains in the review queue.
 */
async function autoAdjudicateNewClaim(claimId: string, accessToken: string) {
  try {
    const record = await intakeRepository.findClaimById(claimId)
    if (!record || record.status !== 'RECEIVED') return
    const result = await runAutoAdjudication(record, accessToken)
    if (result.ok && result.applied) {
      publishIntakeUpdate('claim', result.record.id, toClaimResponse(result.record))
    }
  } catch (error) {
    logger.warn({ err: error, claimId }, 'Auto-adjudication failed for new claim')
  }
}

/** * Fire-and-forget generalized workflow run triggered at claim registration
 * when CLAIMS_WORKFLOW_ENGINE_ENABLED is set. The engine runs the full
 * intake pipeline (context collection, auto-adjudication, Gemini triage,
 * conditional investigation). Failures are logged, never surfaced to the
 * submitter.
 */
async function autoRunClaimWorkflow(claimId: string, accessToken: string) {
  try {
    const record = await intakeRepository.findClaimById(claimId)
    if (!record) return
    const run = await executeWorkflowRun({ claim: record, accessToken, trigger: 'EVENT' })
    const adjudicate = run.steps.find((step) => step.stepId === 'adjudicate')
    if (adjudicate?.detail?.['applied'] === true) {
      const updated = await intakeRepository.findClaimById(claimId)
      if (updated) publishIntakeUpdate('claim', updated.id, toClaimResponse(updated))
    }
  } catch (error) {
    logger.warn({ err: error, claimId }, 'Claim intake workflow failed')
  }
}

