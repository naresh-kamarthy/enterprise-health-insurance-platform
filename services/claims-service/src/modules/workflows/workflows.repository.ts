import type {
  CreateWorkflowRunInput,
  WorkflowRunListFilter,
  WorkflowRunRecord,
  WorkflowRunUpdate,
} from './workflows.types.ts'

export interface WorkflowRunRepository {
  createWorkflowRun(input: CreateWorkflowRunInput): Promise<WorkflowRunRecord>
  updateWorkflowRun(
    id: string,
    update: WorkflowRunUpdate,
  ): Promise<WorkflowRunRecord | undefined>
  findWorkflowRunById(id: string): Promise<WorkflowRunRecord | undefined>
  listWorkflowRuns(filter: WorkflowRunListFilter): Promise<WorkflowRunRecord[]>
}
