import { env } from '../../config/env.ts'
import { connectMongo } from '../../infrastructure/mongo.ts'
import { MongoWorkflowRunRepository } from './workflows.mongoRepository.ts'
import type { WorkflowRunRepository } from './workflows.repository.ts'
import type {
  CreateWorkflowRunInput,
  WorkflowRunListFilter,
  WorkflowRunRecord,
  WorkflowRunUpdate,
} from './workflows.types.ts'

class UninitializedWorkflowRunRepository implements WorkflowRunRepository {
  private fail(): never {
    throw new Error('Workflow run repository has not been initialized')
  }

  createWorkflowRun(_input: CreateWorkflowRunInput): Promise<WorkflowRunRecord> {
    return this.fail()
  }

  updateWorkflowRun(
    _id: string,
    _update: WorkflowRunUpdate,
  ): Promise<WorkflowRunRecord | undefined> {
    return this.fail()
  }

  findWorkflowRunById(_id: string): Promise<WorkflowRunRecord | undefined> {
    return this.fail()
  }

  listWorkflowRuns(_filter: WorkflowRunListFilter): Promise<WorkflowRunRecord[]> {
    return this.fail()
  }
}

class DelegatingWorkflowRunRepository implements WorkflowRunRepository {
  private delegate: WorkflowRunRepository = new UninitializedWorkflowRunRepository()

  setDelegate(repository: WorkflowRunRepository) {
    this.delegate = repository
  }

  createWorkflowRun(input: CreateWorkflowRunInput) {
    return this.delegate.createWorkflowRun(input)
  }

  updateWorkflowRun(id: string, update: WorkflowRunUpdate) {
    return this.delegate.updateWorkflowRun(id, update)
  }

  findWorkflowRunById(id: string) {
    return this.delegate.findWorkflowRunById(id)
  }

  listWorkflowRuns(filter: WorkflowRunListFilter) {
    return this.delegate.listWorkflowRuns(filter)
  }
}

export const workflowRepository = new DelegatingWorkflowRunRepository()

export async function initWorkflowRepository() {
  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI is required for the workflow repository')
  }

  await connectMongo()
  workflowRepository.setDelegate(new MongoWorkflowRunRepository())
}
