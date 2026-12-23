import { env } from '../../config/env.ts'
import { logger } from '../../platform/logger.ts'
import { runAutoAdjudication } from '../intake/intake.adjudication.ts'
import type { ClaimRecord } from '../intake/intake.types.ts'
import { investigationRepository } from '../investigations/investigations.container.ts'
import { evaluateClaimTriage } from './workflows.triage.ts'
import type { ClaimTriageAssessment } from './workflows.triage.ts'
import { workflowRepository } from './workflows.container.ts'
import type {
  WorkflowRunRecord,
  WorkflowStepResultRecord,
} from './workflows.types.ts'

export const CLAIM_INTAKE_WORKFLOW_ID = 'claims.intake_pipeline'
const CLAIM_INTAKE_WORKFLOW_VERSION = 1
const WORKFLOW_ENGINE_ACTOR = 'system:workflow-engine'

type StepExecutionStatus = 'SUCCEEDED' | 'SKIPPED' | 'FAILED'

type StepExecution = {
  status: StepExecutionStatus
  summary: string
  detail?: Record<string, unknown> | undefined
  output?: Record<string, unknown> | undefined
}

type StepContext = {
  claim: ClaimRecord
  accessToken: string
  runId: string
  outputs: Record<string, unknown>
}

type WorkflowStep = {
  id: string
  type: string
  runIf?: ((ctx: StepContext) => boolean) | undefined
  execute: (ctx: StepContext) => Promise<StepExecution>
}

type WorkflowDefinition = {
  id: string
  version: number
  steps: WorkflowStep[]
}

function openSignalsOf(claim: ClaimRecord) {
  return claim.signals.filter((signal) => signal.status === 'OPEN')
}

function triageOutput(ctx: StepContext): ClaimTriageAssessment | undefined {
  const wrapper = ctx.outputs['gemini_triage']
  const triage =
    wrapper && typeof wrapper === 'object'
      ? (wrapper as { triage?: unknown }).triage
      : undefined
  return triage && typeof triage === 'object'
    ? (triage as ClaimTriageAssessment)
    : undefined
}

function buildClaimIntakeSteps(): WorkflowStep[] {
  return [
    {
      id: 'collect_context',
      type: 'COLLECT_CONTEXT',
      execute: async ({ claim }) => {
        const openSignals = openSignalsOf(claim)
        return {
          status: 'SUCCEEDED',
          summary: `Claim ${claim.reference}: ${openSignals.length} open signal(s), status ${claim.status}`,
          detail: {
            claimStatus: claim.status,
            claimedAmountPaise: claim.claimedAmountPaise,
            openSignalCount: openSignals.length,
            openSignalTypes: openSignals.map((signal) => signal.type),
          },
        }
      },
    },
    {
      id: 'adjudicate',
      type: 'AUTO_ADJUDICATE',
      execute: async ({ claim, accessToken }) => {
        if (!env.CLAIMS_AUTO_ADJUDICATION_ENABLED) {
          return {
            status: 'SKIPPED',
            summary: 'Auto-adjudication disabled (CLAIMS_AUTO_ADJUDICATION_ENABLED=false)',
          }
        }
        const result = await runAutoAdjudication(claim, accessToken)
        if (!result.ok) {
          if (result.reason === 'INVALID_STATE') {
            return {
              status: 'SKIPPED',
              summary: `Claim ${claim.reference} is not adjudicable in status ${claim.status}`,
            }
          }
          return {
            status: 'FAILED',
            summary: `Auto-adjudication failed: ${result.reason}`,
          }
        }
        return {
          status: 'SUCCEEDED',
          summary: `Auto-adjudication ${result.evaluation.outcome}${result.applied ? ' (applied)' : ''}`,
          detail: {
            outcome: result.evaluation.outcome,
            applied: result.applied,
            reasons: result.evaluation.reasons.slice(0, 5),
            settlement: result.evaluation.settlement ?? null,
          },
          output: { outcome: result.evaluation.outcome },
        }
      },
    },
    {
      id: 'gemini_triage',
      type: 'GEMINI_TRIAGE',
      execute: async ({ claim }) => {
        const triage = await evaluateClaimTriage({
          claim,
          openSignals: openSignalsOf(claim),
        })
        return {
          status: 'SUCCEEDED',
          summary: `Triage ${triage.action} via ${triage.engine} (${triage.confidence}% confidence): ${triage.summary}`,
          detail: {
            action: triage.action,
            confidence: triage.confidence,
            engine: triage.engine,
            summary: triage.summary,
            flags: triage.flags,
          },
          output: { triage },
        }
      },
    },
    {
      id: 'open_investigation',
      type: 'OPEN_INVESTIGATION',
      runIf: (ctx) => {
        const triage = triageOutput(ctx)
        return (
          triage?.action === 'OPEN_INVESTIGATION' &&
          triage.confidence >= env.CLAIMS_WORKFLOW_INVESTIGATION_MIN_CONFIDENCE
        )
      },
      execute: async ({ claim, runId }) => {
        const existing = await investigationRepository.findOpenInvestigationForSubject(
          'CLAIM',
          claim.id,
        )
        if (existing) {
          return {
            status: 'SKIPPED',
            summary: `An open investigation already exists for this claim (${existing.reference})`,
            detail: { investigationId: existing.id, reference: existing.reference },
          }
        }
        try {
          const created = await investigationRepository.createInvestigationWithOutbox(
            {
              subjectType: 'CLAIM',
              subjectId: claim.id,
              memberId: claim.memberId,
              providerId: claim.providerId,
              userId: WORKFLOW_ENGINE_ACTOR,
              idempotencyKey: `wfrun-${runId}-investigation`,
            },
            {
              type: 'claims.investigation.updated',
              investigationId: '',
              subjectType: 'CLAIM',
              subjectId: claim.id,
              memberId: claim.memberId,
              status: 'OPEN',
              reference: '',
            },
          )
          return {
            status: 'SUCCEEDED',
            summary: `Investigation ${created.reference} opened for claim ${claim.reference}`,
            detail: { investigationId: created.id, reference: created.reference },
          }
        } catch (error) {
          const raced = await investigationRepository.findOpenInvestigationForSubject(
            'CLAIM',
            claim.id,
          )
          if (raced) {
            return {
              status: 'SKIPPED',
              summary: `An open investigation already exists for this claim (${raced.reference})`,
              detail: { investigationId: raced.id, reference: raced.reference },
            }
          }
          throw error
        }
      },
    },
  ]
}

const WORKFLOW_DEFINITIONS: Record<string, WorkflowDefinition> = {
  [CLAIM_INTAKE_WORKFLOW_ID]: {
    id: CLAIM_INTAKE_WORKFLOW_ID,
    version: CLAIM_INTAKE_WORKFLOW_VERSION,
    steps: buildClaimIntakeSteps(),
  },
}

export function getWorkflowDefinition(workflowId: string) {
  return WORKFLOW_DEFINITIONS[workflowId]
}

/** * Executes a workflow definition against a claim. Each step is recorded
 * progressively on the run; a failed step does not abort the run — the
 * engine is best-effort automation on top of deterministic services.
 */
export async function executeWorkflowRun(params: {
  claim: ClaimRecord
  accessToken: string
  trigger: 'EVENT' | 'MANUAL'
  workflowId?: string | undefined
}): Promise<WorkflowRunRecord> {
  const workflowId = params.workflowId ?? CLAIM_INTAKE_WORKFLOW_ID
  const definition = getWorkflowDefinition(workflowId)
  if (!definition) {
    throw new Error(`Unknown workflow: ${workflowId}`)
  }

  const initialSteps: WorkflowStepResultRecord[] = definition.steps.map((step) => ({
    stepId: step.id,
    type: step.type,
    status: 'PENDING',
    summary: null,
    detail: null,
  }))

  const run = await workflowRepository.createWorkflowRun({
    workflowId: definition.id,
    workflowVersion: definition.version,
    subjectType: 'CLAIM',
    subjectId: params.claim.id,
    memberId: params.claim.memberId,
    claimId: params.claim.id,
    trigger: params.trigger,
    steps: initialSteps,
    startedAt: new Date(),
  })

  const outputs: Record<string, unknown> = {}
  const ctx: StepContext = {
    claim: params.claim,
    accessToken: params.accessToken,
    runId: run.id,
    outputs,
  }
  const results: WorkflowStepResultRecord[] = []

  try {
    for (const step of definition.steps) {
      if (step.runIf && !step.runIf(ctx)) {
        results.push({
          stepId: step.id,
          type: step.type,
          status: 'SKIPPED',
          summary: 'Condition not met',
          detail: null,
        })
      } else {
        try {
          const execution = await step.execute(ctx)
          if (execution.output) outputs[step.id] = execution.output
          results.push({
            stepId: step.id,
            type: step.type,
            status: execution.status,
            summary: execution.summary,
            detail: execution.detail ?? null,
          })
        } catch (error) {
          logger.warn(
            { err: error, runId: run.id, stepId: step.id },
            'Workflow step failed',
          )
          results.push({
            stepId: step.id,
            type: step.type,
            status: 'FAILED',
            summary: (error instanceof Error ? error.message : 'Step failed').slice(0, 500),
            detail: null,
          })
        }
      }
      await workflowRepository.updateWorkflowRun(run.id, { steps: [...results] })
    }
    return (
      (await workflowRepository.updateWorkflowRun(run.id, {
        status: 'COMPLETED',
        steps: results,
        completedAt: new Date(),
      })) ?? run
    )
  } catch (error) {
    logger.error({ err: error, runId: run.id }, 'Workflow run aborted')
    await workflowRepository
      .updateWorkflowRun(run.id, { status: 'FAILED', steps: results, completedAt: new Date() })
      .catch(() => undefined)
    throw error
  }
}
