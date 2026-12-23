import type {
  Principal,
  TriggerWorkflowRequest,
  WorkflowRun,
  WorkflowRunQuery,
} from '@ehim/contracts'
import { logger } from '../../platform/logger.ts'
import { intakeRepository } from '../intake/intake.container.ts'
import {
  CLAIM_INTAKE_WORKFLOW_ID,
  executeWorkflowRun,
  getWorkflowDefinition,
} from './workflows.engine.ts'
import { workflowRepository } from './workflows.container.ts'
import { authorizeClaims } from '../../platform/abac.policies.ts'
import type { WorkflowRunRecord } from './workflows.types.ts'

const DEFAULT_LIST_LIMIT = 50

function toWorkflowRunResponse(record: WorkflowRunRecord): WorkflowRun {
  return {
    id: record.id,
    workflowId: record.workflowId,
    workflowVersion: record.workflowVersion,
    subjectType: record.subjectType,
    subjectId: record.subjectId,
    memberId: record.memberId,
    claimId: record.claimId,
    status: record.status,
    trigger: record.trigger,
    steps: record.steps.map((step) => ({
      stepId: step.stepId,
      type: step.type,
      status: step.status,
      summary: step.summary,
      detail: step.detail,
    })),
    startedAt: record.startedAt.toISOString(),
    completedAt: record.completedAt ? record.completedAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
  }
}

export async function listWorkflowRuns(
  principal: Principal,
  query: WorkflowRunQuery,
): Promise<WorkflowRun[] | undefined> {
  if (!authorizeClaims(principal, 'workflow:view').allowed) return undefined
  const records = await workflowRepository.listWorkflowRuns({
    claimId: query.claimId,
    subjectType: query.subjectType,
    status: query.status,
    limit: query.limit ?? DEFAULT_LIST_LIMIT,
  })
  return records.map(toWorkflowRunResponse)
}

export async function getWorkflowRun(
  principal: Principal,
  runId: string,
): Promise<WorkflowRun | undefined> {
  if (!authorizeClaims(principal, 'workflow:view').allowed) return undefined
  const record = await workflowRepository.findWorkflowRunById(runId)
  return record ? toWorkflowRunResponse(record) : undefined
}

type TriggerWorkflowResult =
  | { ok: true; run: WorkflowRun }
  | { ok: false; reason: 'FORBIDDEN' | 'NOT_FOUND' | 'UNKNOWN_WORKFLOW' | 'FAILED' }

export async function triggerWorkflowRun(
  principal: Principal,
  accessToken: string,
  input: TriggerWorkflowRequest,
): Promise<TriggerWorkflowResult> {
  if (!authorizeClaims(principal, 'workflow:trigger').allowed) {
    return { ok: false, reason: 'FORBIDDEN' }
  }

  const workflowId = input.workflowId ?? CLAIM_INTAKE_WORKFLOW_ID
  if (!getWorkflowDefinition(workflowId)) {
    return { ok: false, reason: 'UNKNOWN_WORKFLOW' }
  }

  const claim = await intakeRepository.findClaimById(input.claimId)
  if (!claim) {
    return { ok: false, reason: 'NOT_FOUND' }
  }

  try {
    const run = await executeWorkflowRun({
      claim,
      accessToken,
      trigger: 'MANUAL',
      workflowId,
    })
    return { ok: true, run: toWorkflowRunResponse(run) }
  } catch (error) {
    logger.error({ err: error, claimId: claim.id, workflowId }, 'Manual workflow trigger failed')
    return { ok: false, reason: 'FAILED' }
  }
}
