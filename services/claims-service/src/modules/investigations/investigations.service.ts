import { randomUUID } from 'node:crypto'
import type {
  AddInvestigationFindingRequest,
  CloseInvestigationRequest,
  CreateInvestigationRequest,
  Investigation,
  InvestigationQuery,
  Principal,
  SetInvestigationRecommendationRequest,
} from '@ehim/contracts'
import { OPEN_INVESTIGATION_STATUSES } from '@ehim/contracts'
import { env } from '../../config/env.ts'
import { logger } from '../../platform/logger.ts'
import { intakeRepository, publishIntakeUpdate } from '../intake/index.ts'
import { toClaimResponse } from '../intake/intake.service.ts'
import { authorizeClaims } from '../../platform/abac.policies.ts'
import { executeWorkflowRun } from '../workflows/workflows.engine.ts'
import { investigationRepository } from './investigations.container.ts'
import type { InvestigationRecord } from './investigations.types.ts'

const DEFAULT_LIST_LIMIT = 50

function toIso(date: Date) {
  return date.toISOString()
}

/**
 * Converts an InvestigationRecord to an Investigation response object.
 * @param record - The InvestigationRecord to convert.
 * @returns An Investigation object with the corresponding fields.
 */
function toInvestigationResponse(record: InvestigationRecord): Investigation {
  return {
    id: record.id,
    reference: record.reference,
    subjectType: record.subjectType,
    subjectId: record.subjectId,
    memberId: record.memberId,
    providerId: record.providerId,
    status: record.status,
    assignedTo: record.assignedTo,
    findings: record.findings,
    recommendation: record.recommendation,
    recommendationNote: record.recommendationNote,
    outcome: record.outcome,
    statusHistory: record.statusHistory,
    createdBy: record.userId,
    createdAt: toIso(record.createdAt),
    updatedAt: toIso(record.updatedAt),
  }
}

type SubjectResolution =
  | { ok: true; memberId: string; providerId: string | null }
  | { ok: false }

/**
 * Resolves the subject of an investigation based on its type and ID.
 * @param subjectType - The type of the subject (e.g., 'CLAIM' or 'PRIOR_AUTHORIZATION').
 * @param subjectId - The ID of the subject to resolve.
 * @returns A promise that resolves to a SubjectResolution object indicating success or failure.
 */ 
async function resolveSubject(
  subjectType: CreateInvestigationRequest['subjectType'],
  subjectId: string,
): Promise<SubjectResolution> {
  if (subjectType === 'CLAIM') {
    const claim = await intakeRepository.findClaimById(subjectId)
    return claim
      ? { ok: true, memberId: claim.memberId, providerId: claim.providerId }
      : { ok: false }
  }
  const priorAuthorization = await intakeRepository.findPriorAuthorizationById(subjectId)
  return priorAuthorization
    ? { ok: true, memberId: priorAuthorization.memberId, providerId: priorAuthorization.providerId }
    : { ok: false }
}

/**
 * Creates an investigation event object based on the provided InvestigationRecord.
 * @param record - The InvestigationRecord to create the event from.
 * @returns An object representing the investigation event.
 */
function investigationEvent(record: InvestigationRecord) {
  return {
    type: 'claims.investigation.updated' as const,
    investigationId: record.id,
    subjectType: record.subjectType,
    subjectId: record.subjectId,
    memberId: record.memberId,
    status: record.status,
    reference: record.reference,
  }
}

type InvestigationMutationResult =
  | { ok: true; investigation: Investigation }
  | { ok: false; reason: string }

/**
 * Creates a new investigation based on the provided input and principal.
 * @param principal - The principal (user) initiating the investigation creation.
 * @param idempotencyKey - A unique key to ensure idempotent creation of investigations.
 * @param input - The input data for creating the investigation.
 * @returns A promise that resolves to an object indicating success or failure of the investigation creation.
 */  
export async function createInvestigation(
  principal: Principal,
  idempotencyKey: string,
  input: CreateInvestigationRequest,
): Promise<
  | { ok: true; investigation: Investigation; replayed: boolean }
  | { ok: false; reason: 'FORBIDDEN' | 'SUBJECT_NOT_FOUND' | 'DUPLICATE_INVESTIGATION' }
> {
  if (!authorizeClaims(principal, 'investigation:act').allowed) return { ok: false, reason: 'FORBIDDEN' }

  const replayed = await investigationRepository.findInvestigationByIdempotencyKey(
    principal.subject,
    idempotencyKey,
  )
  if (replayed) {
    return { ok: true, investigation: toInvestigationResponse(replayed), replayed: true }
  }

  const subject = await resolveSubject(input.subjectType, input.subjectId)
  if (!subject.ok) return { ok: false, reason: 'SUBJECT_NOT_FOUND' }

  const open = await investigationRepository.findOpenInvestigationForSubject(
    input.subjectType,
    input.subjectId,
  )
  if (open) return { ok: false, reason: 'DUPLICATE_INVESTIGATION' }

  try {
    const created = await investigationRepository.createInvestigationWithOutbox(
      {
        subjectType: input.subjectType,
        subjectId: input.subjectId,
        memberId: subject.memberId,
        providerId: subject.providerId,
        userId: principal.subject,
        idempotencyKey,
      },
      {
        type: 'claims.investigation.updated',
        investigationId: '',
        subjectType: input.subjectType,
        subjectId: input.subjectId,
        memberId: subject.memberId,
        status: 'OPEN',
        reference: '',
      },
    )
    return { ok: true, investigation: toInvestigationResponse(created), replayed: false }
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      (error as { code?: number }).code === 11000
    ) {
      const byKey = await investigationRepository.findInvestigationByIdempotencyKey(
        principal.subject,
        idempotencyKey,
      )
      if (byKey) {
        return { ok: true, investigation: toInvestigationResponse(byKey), replayed: true }
      }
      return { ok: false, reason: 'DUPLICATE_INVESTIGATION' }
    }
    throw error
  }
}

/**
 * Lists investigations based on the provided query and principal.
 * @param principal - The principal (user) requesting the list of investigations.
 * @param query - The query parameters for filtering investigations.
 * @returns A promise that resolves to an array of investigation records or undefined if the user lacks the necessary permissions.
 */
export async function listInvestigations(
  principal: Principal,
  query: InvestigationQuery,
): Promise<Investigation[] | undefined> {
  if (!authorizeClaims(principal, 'investigation:view').allowed) return undefined
  const records = await investigationRepository.listInvestigations({
    ...(query.subjectType ? { subjectType: query.subjectType } : {}),
    ...(query.subjectId ? { subjectId: query.subjectId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.assignedToMe ? { assignedTo: principal.subject } : {}),
    limit: query.limit ?? DEFAULT_LIST_LIMIT,
  })
  return records.map(toInvestigationResponse)
}

/**
 * Retrieves a specific investigation by its ID for the given principal.
 * @param principal - The principal (user) requesting the investigation.
 * @param investigationId - The ID of the investigation to retrieve.
 * @returns A promise that resolves to the investigation record or undefined if the user lacks the necessary permissions.
 */
export async function getInvestigation(
  principal: Principal,
  investigationId: string,
): Promise<Investigation | undefined> {
  if (!authorizeClaims(principal, 'investigation:view').allowed) return undefined
  const record = await investigationRepository.findInvestigationById(investigationId)
  return record ? toInvestigationResponse(record) : undefined
}

/**
 * Starts an investigation by updating its status to 'IN_PROGRESS' and assigning it to the principal.
 * @param principal - The principal (user) initiating the investigation start.
 * @param investigationId - The ID of the investigation to start.
 * @returns A promise that resolves to an object indicating success or failure of the investigation start.
 */
export async function startInvestigation(
  principal: Principal,
  investigationId: string,
): Promise<InvestigationMutationResult> {
  if (!authorizeClaims(principal, 'investigation:act').allowed) return { ok: false, reason: 'FORBIDDEN' }

  const record = await investigationRepository.findInvestigationById(investigationId)
  if (!record) return { ok: false, reason: 'NOT_FOUND' }
  if (record.status === 'CLOSED') return { ok: false, reason: 'INVALID_STATE' }
  if (record.assignedTo && record.assignedTo !== principal.subject) {
    return { ok: false, reason: 'ALREADY_ASSIGNED' }
  }
  if (record.status !== 'OPEN') return { ok: false, reason: 'INVALID_STATE' }

  const updated = await investigationRepository.applyInvestigationUpdate(
    investigationId,
    ['OPEN'],
    {
      status: 'IN_PROGRESS',
      assignedTo: principal.subject,
      historyEntry: {
        status: 'IN_PROGRESS',
        changedAt: new Date(),
        changedBy: principal.subject,
        note: 'Investigation started',
      },
      event: investigationEvent({ ...record, status: 'IN_PROGRESS' }),
    },
  )
  if (!updated) return { ok: false, reason: 'INVALID_STATE' }
  return { ok: true, investigation: toInvestigationResponse(updated) }
}

/**
 * Adds a finding to an investigation, updating its status and recording the finding details.
 * @param principal - The principal (user) adding the finding.
 * @param investigationId - The ID of the investigation to which to add the finding.
 * @param input - The details of the finding to add.
 * @returns A promise that resolves to an object indicating success or failure of the operation.
 */
export async function addInvestigationFinding(
  principal: Principal,
  investigationId: string,
  input: AddInvestigationFindingRequest,
  accessToken?: string,
): Promise<InvestigationMutationResult> {
  if (!authorizeClaims(principal, 'investigation:act').allowed) return { ok: false, reason: 'FORBIDDEN' }

  const record = await investigationRepository.findInvestigationById(investigationId)
  if (!record) return { ok: false, reason: 'NOT_FOUND' }
  if (record.status === 'OPEN') return { ok: false, reason: 'NOT_STARTED' }
  if (record.status === 'CLOSED') return { ok: false, reason: 'INVALID_STATE' }

  let signalDispositionApplied = false
  if (input.signalDisposition) {
    if (record.subjectType !== 'CLAIM' || !input.signalId) {
      return { ok: false, reason: 'SIGNAL_NOT_SUPPORTED' }
    }
    const applied = await intakeRepository.updateClaimSignalStatus(
      record.subjectId,
      input.signalId,
      input.signalDisposition,
    )
    if (!applied) return { ok: false, reason: 'SIGNAL_NOT_FOUND' }
    signalDispositionApplied = true
  }

  const updated = await investigationRepository.applyInvestigationUpdate(
    investigationId,
    ['IN_PROGRESS', 'FINDINGS_RECORDED'],
    {
      status: 'FINDINGS_RECORDED',
      finding: {
        id: `fnd_${randomUUID()}`,
        note: input.note,
        signalId: input.signalId ?? null,
        signalDisposition: input.signalDisposition ?? null,
        authorId: principal.subject,
        createdAt: new Date().toISOString(),
      },
      historyEntry: {
        status: 'FINDINGS_RECORDED',
        changedAt: new Date(),
        changedBy: principal.subject,
        note: input.note.slice(0, 500),
      },
      event: investigationEvent({ ...record, status: 'FINDINGS_RECORDED' }),
    },
  )
  if (!updated) return { ok: false, reason: 'INVALID_STATE' }

  // A dispositioned signal changes what automation would conclude — re-run the
  // claim workflow so adjudication/triage reflect the resolved signal set.
  // Fire-and-forget: failures are logged, never surfaced to the examiner.
  if (signalDispositionApplied && record.subjectType === 'CLAIM') {
    void rerunClaimWorkflowAfterSignalDisposition(record.subjectId, accessToken)
  }

  return { ok: true, investigation: toInvestigationResponse(updated) }
}

/** * Fire-and-forget workflow re-run after a claim signal is dispositioned.
 * The adjudicate step can now approve the claim once no OPEN signals remain;
 * the claim update is pushed over realtime when a decision is applied.
 */
async function rerunClaimWorkflowAfterSignalDisposition(
  claimId: string,
  accessToken: string | undefined,
) {
  if (!env.CLAIMS_WORKFLOW_ENGINE_ENABLED || !accessToken) return
  try {
    const claim = await intakeRepository.findClaimById(claimId)
    if (!claim) return
    const run = await executeWorkflowRun({ claim, accessToken, trigger: 'EVENT' })
    const adjudicate = run.steps.find((step) => step.stepId === 'adjudicate')
    if (adjudicate?.detail?.['applied'] === true) {
      const updated = await intakeRepository.findClaimById(claimId)
      if (updated) publishIntakeUpdate('claim', updated.id, toClaimResponse(updated))
    }
  } catch (error) {
    logger.warn(
      { err: error, claimId },
      'Claim workflow re-run after signal disposition failed',
    )
  }
}

/**
 * Sets the recommendation for an investigation, updating its status and recording the recommendation details.
 * @param principal - The principal (user) setting the recommendation.
 * @param investigationId - The ID of the investigation for which to set the recommendation.
 * @param input - The details of the recommendation to set.
 * @returns A promise that resolves to an object indicating success or failure of the operation.
 */
export async function setInvestigationRecommendation(
  principal: Principal,
  investigationId: string,
  input: SetInvestigationRecommendationRequest,
): Promise<InvestigationMutationResult> {
  if (!authorizeClaims(principal, 'investigation:act').allowed) return { ok: false, reason: 'FORBIDDEN' }

  const record = await investigationRepository.findInvestigationById(investigationId)
  if (!record) return { ok: false, reason: 'NOT_FOUND' }
  if (record.status === 'CLOSED') return { ok: false, reason: 'INVALID_STATE' }

  const updated = await investigationRepository.applyInvestigationUpdate(
    investigationId,
    [...OPEN_INVESTIGATION_STATUSES],
    {
      recommendation: input.recommendation,
      recommendationNote: input.note ?? null,
      historyEntry: {
        status: record.status,
        changedAt: new Date(),
        changedBy: principal.subject,
        note: `Recommendation: ${input.recommendation}`,
      },
      event: {
        ...investigationEvent(record),
        recommendation: input.recommendation,
      },
    },
  )
  if (!updated) return { ok: false, reason: 'INVALID_STATE' }
  return { ok: true, investigation: toInvestigationResponse(updated) }
}

/**
 * Closes an investigation, updating its status and recording the close details.
 * @param principal - The principal (user) closing the investigation.
 * @param investigationId - The ID of the investigation to close.
 * @param input - The details of the close request.
 * @returns A promise that resolves to an object indicating success or failure of the operation.
 */
export async function closeInvestigation(
  principal: Principal,
  investigationId: string,
  input: CloseInvestigationRequest,
): Promise<InvestigationMutationResult> {
  if (!authorizeClaims(principal, 'investigation:act').allowed) return { ok: false, reason: 'FORBIDDEN' }

  const record = await investigationRepository.findInvestigationById(investigationId)
  if (!record) return { ok: false, reason: 'NOT_FOUND' }
  if (record.status === 'CLOSED') return { ok: false, reason: 'INVALID_STATE' }

  const updated = await investigationRepository.applyInvestigationUpdate(
    investigationId,
    [...OPEN_INVESTIGATION_STATUSES],
    {
      status: 'CLOSED',
      outcome: input.outcome,
      historyEntry: {
        status: 'CLOSED',
        changedAt: new Date(),
        changedBy: principal.subject,
        note: input.note ?? `Outcome: ${input.outcome}`,
      },
      event: {
        ...investigationEvent({ ...record, status: 'CLOSED' }),
        outcome: input.outcome,
      },
    },
  )
  if (!updated) return { ok: false, reason: 'INVALID_STATE' }
  return { ok: true, investigation: toInvestigationResponse(updated) }
}
