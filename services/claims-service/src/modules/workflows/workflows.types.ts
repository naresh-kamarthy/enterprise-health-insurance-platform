import type {
  WorkflowRunStatus,
  WorkflowStepStatus,
  WorkflowSubjectType,
} from '@ehim/contracts'

export type WorkflowStepResultRecord = {
  stepId: string
  type: string
  status: WorkflowStepStatus
  summary: string | null
  detail: Record<string, unknown> | null
}

export type WorkflowRunRecord = {
  id: string
  workflowId: string
  workflowVersion: number
  subjectType: WorkflowSubjectType
  subjectId: string
  memberId: string | null
  claimId: string | null
  status: WorkflowRunStatus
  trigger: 'EVENT' | 'MANUAL'
  steps: WorkflowStepResultRecord[]
  startedAt: Date
  completedAt: Date | null
  createdAt: Date
}

export type CreateWorkflowRunInput = {
  workflowId: string
  workflowVersion: number
  subjectType: WorkflowSubjectType
  subjectId: string
  memberId: string | null
  claimId: string | null
  trigger: 'EVENT' | 'MANUAL'
  steps: WorkflowStepResultRecord[]
  startedAt: Date
}

export type WorkflowRunUpdate = {
  status?: WorkflowRunStatus
  steps?: WorkflowStepResultRecord[]
  completedAt?: Date | null
}

export type WorkflowRunListFilter = {
  claimId?: string | undefined
  subjectType?: WorkflowSubjectType | undefined
  subjectId?: string | undefined
  status?: WorkflowRunStatus | undefined
  limit: number
}
