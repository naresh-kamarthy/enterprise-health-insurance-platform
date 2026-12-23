import { randomUUID } from 'node:crypto'
import {
  decryptField,
  encryptField,
} from '../../platform/fieldEncryption.ts'
import type { WorkflowRunRepository } from './workflows.repository.ts'
import type {
  CreateWorkflowRunInput,
  WorkflowRunListFilter,
  WorkflowRunRecord,
  WorkflowRunUpdate,
  WorkflowStepResultRecord,
} from './workflows.types.ts'
import { WorkflowRunModel } from './infrastructure/mongoModels.ts'

type WorkflowRunDocument = {
  _id: string
  workflowId: string
  workflowVersion: number
  subjectType: WorkflowRunRecord['subjectType']
  subjectId: string
  memberId?: string | null
  claimId?: string | null
  status: WorkflowRunRecord['status']
  trigger: WorkflowRunRecord['trigger']
  steps?: StoredWorkflowStep[]
  startedAt: Date
  completedAt?: Date | null
  createdAt: Date
}

// Step summaries and details can embed claim/member free text, so both are
// stored as AES-256-GCM ciphertext (`ehim-enc-v1:...`).
type StoredWorkflowStep = Omit<WorkflowStepResultRecord, 'summary' | 'detail'> & {
  summary: string | null
  detail: unknown
}

function encryptSteps(steps: WorkflowStepResultRecord[]): StoredWorkflowStep[] {
  return steps.map((step) => ({
    ...step,
    summary: step.summary === null ? null : encryptField(step.summary),
    detail: step.detail === null ? null : encryptField(step.detail),
  }))
}

function decryptSteps(steps: StoredWorkflowStep[]): WorkflowStepResultRecord[] {
  return steps.map((step) => ({
    ...step,
    summary: decryptField<string | null>(step.summary),
    detail: decryptField<Record<string, unknown> | null>(step.detail),
  }))
}

function toWorkflowRun(document: WorkflowRunDocument): WorkflowRunRecord {
  return {
    id: document._id,
    workflowId: document.workflowId,
    workflowVersion: document.workflowVersion,
    subjectType: document.subjectType,
    subjectId: document.subjectId,
    memberId: document.memberId ?? null,
    claimId: document.claimId ?? null,
    status: document.status,
    trigger: document.trigger,
    steps: decryptSteps(document.steps ?? []),
    startedAt: document.startedAt,
    completedAt: document.completedAt ?? null,
    createdAt: document.createdAt,
  }
}

export class MongoWorkflowRunRepository implements WorkflowRunRepository {
  async createWorkflowRun(input: CreateWorkflowRunInput) {
    const now = new Date()
    const document = {
      _id: `wfr_${randomUUID()}`,
      workflowId: input.workflowId,
      workflowVersion: input.workflowVersion,
      subjectType: input.subjectType,
      subjectId: input.subjectId,
      memberId: input.memberId,
      claimId: input.claimId,
      status: 'RUNNING' as const,
      trigger: input.trigger,
      steps: encryptSteps(input.steps),
      startedAt: input.startedAt,
      completedAt: null,
      createdAt: now,
    }
    await WorkflowRunModel.create(document)
    return toWorkflowRun(document)
  }

  async updateWorkflowRun(id: string, update: WorkflowRunUpdate) {
    const $set: Record<string, unknown> = {}
    if (update.status !== undefined) $set.status = update.status
    if (update.steps !== undefined) $set.steps = encryptSteps(update.steps)
    if (update.completedAt !== undefined) $set.completedAt = update.completedAt
    const document: WorkflowRunDocument | null = await WorkflowRunModel.findOneAndUpdate(
      { _id: id },
      { $set },
      { returnDocument: 'after' },
    ).lean()
    return document ? toWorkflowRun(document) : undefined
  }

  async findWorkflowRunById(id: string) {
    const document: WorkflowRunDocument | null = await WorkflowRunModel.findById(id).lean()
    return document ? toWorkflowRun(document) : undefined
  }

  async listWorkflowRuns(filter: WorkflowRunListFilter) {
    const query: Record<string, unknown> = {}
    if (filter.claimId) query.claimId = filter.claimId
    if (filter.subjectType) query.subjectType = filter.subjectType
    if (filter.subjectId) query.subjectId = filter.subjectId
    if (filter.status) query.status = filter.status
    const documents: WorkflowRunDocument[] = await WorkflowRunModel.find(query)
      .sort({ createdAt: -1 })
      .limit(filter.limit)
      .lean()
    return documents.map(toWorkflowRun)
  }
}
