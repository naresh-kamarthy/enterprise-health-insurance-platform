import {
  triggerWorkflowRequestSchema,
  triggerWorkflowResponseSchema,
  workflowRunsResponseSchema,
  type TriggerWorkflowRequest,
  type WorkflowRun,
  type WorkflowRunQuery,
  type WorkflowRunStatus,
  type WorkflowSubjectType,
} from '@ehim/contracts'
import { fetchAuthorizedJson } from '@/shared/lib/http'

function toQuery(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value))
  }
  const qs = search.toString()
  return qs ? `?${qs}` : ''
}

export async function listWorkflowRuns(options?: {
  claimId?: string | undefined
  subjectType?: WorkflowSubjectType | undefined
  status?: WorkflowRunStatus | undefined
  limit?: number | undefined
}): Promise<WorkflowRun[]> {
  const query: WorkflowRunQuery = {
    ...(options?.claimId ? { claimId: options.claimId } : {}),
    ...(options?.subjectType ? { subjectType: options.subjectType } : {}),
    ...(options?.status ? { status: options.status } : {}),
    ...(options?.limit ? { limit: options.limit } : {}),
  }
  const body = await fetchAuthorizedJson(
    `/api/v1/workflows/runs${toQuery({
      claimId: query.claimId,
      subjectType: query.subjectType,
      status: query.status,
      limit: query.limit,
    })}`,
  )
  return workflowRunsResponseSchema.parse(body).runs
}

export async function triggerWorkflowRun(
  input: TriggerWorkflowRequest,
): Promise<WorkflowRun> {
  const body = await fetchAuthorizedJson('/api/v1/workflows/runs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(triggerWorkflowRequestSchema.parse(input)),
  })
  return triggerWorkflowResponseSchema.parse(body).run
}
