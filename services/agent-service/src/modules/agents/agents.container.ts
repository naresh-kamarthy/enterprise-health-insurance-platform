import { env } from '../../config/env.ts'
import { fieldCipher } from '../../platform/fieldCipher.ts'
import { connectMongo } from '../../infrastructure/mongo.ts'
import { HttpMemberDirectory } from './agents.downstream.ts'
import { MongoAgentRepository } from './agents.mongoRepository.ts'
import type { AgentRepository } from './agents.repository.ts'
import type {
  AgentListFilter,
  AgentRecord,
  CreateAgentInput,
  UpdateAgentInput,
} from './agents.types.ts'
import type { AgentEventRecord } from './agents.types.ts'

class UninitializedAgentRepository implements AgentRepository {
  private fail(): never {
    throw new Error('Agents repository has not been initialized')
  }

  createAgentWithOutbox(
    _input: CreateAgentInput,
    _event: Omit<AgentEventRecord, 'id' | 'occurredAt'>,
  ): Promise<AgentRecord> {
    return this.fail()
  }

  findAgentById(_id: string): Promise<AgentRecord | undefined> {
    return this.fail()
  }

  findAgentByIdempotencyKey(
    _createdBy: string,
    _key: string,
  ): Promise<AgentRecord | undefined> {
    return this.fail()
  }

  findAgentByUserId(_userId: string): Promise<AgentRecord | undefined> {
    return this.fail()
  }

  findAgentByAssignedMemberId(_memberId: string): Promise<AgentRecord | undefined> {
    return this.fail()
  }

  updateAgent(_id: string, _patch: UpdateAgentInput): Promise<AgentRecord | undefined> {
    return this.fail()
  }

  transitionAgentStatus(
    _id: string,
    _fromStatuses: AgentRecord['status'][],
    _toStatus: AgentRecord['status'],
    _historyEntry: {
      status: string
      changedAt: Date
      changedBy: string
      note: string | null
    },
    _event: Omit<AgentEventRecord, 'id' | 'occurredAt'>,
  ): Promise<AgentRecord | undefined> {
    return this.fail()
  }

  addAssignedMember(_id: string, _memberId: string): Promise<AgentRecord | undefined> {
    return this.fail()
  }

  removeAssignedMember(_id: string, _memberId: string): Promise<AgentRecord | undefined> {
    return this.fail()
  }

  listAgents(_filter: AgentListFilter): Promise<AgentRecord[]> {
    return this.fail()
  }
}

class DelegatingAgentRepository implements AgentRepository {
  private delegate: AgentRepository = new UninitializedAgentRepository()

  setDelegate(repository: AgentRepository) {
    this.delegate = repository
  }

  createAgentWithOutbox(
    input: CreateAgentInput,
    event: Omit<AgentEventRecord, 'id' | 'occurredAt'>,
  ) {
    return this.delegate.createAgentWithOutbox(input, event)
  }

  findAgentById(id: string) {
    return this.delegate.findAgentById(id)
  }

  findAgentByIdempotencyKey(createdBy: string, key: string) {
    return this.delegate.findAgentByIdempotencyKey(createdBy, key)
  }

  findAgentByUserId(userId: string) {
    return this.delegate.findAgentByUserId(userId)
  }

  findAgentByAssignedMemberId(memberId: string) {
    return this.delegate.findAgentByAssignedMemberId(memberId)
  }

  updateAgent(id: string, patch: UpdateAgentInput) {
    return this.delegate.updateAgent(id, patch)
  }

  transitionAgentStatus(
    id: string,
    fromStatuses: AgentRecord['status'][],
    toStatus: AgentRecord['status'],
    historyEntry: {
      status: string
      changedAt: Date
      changedBy: string
      note: string | null
    },
    event: Omit<AgentEventRecord, 'id' | 'occurredAt'>,
  ) {
    return this.delegate.transitionAgentStatus(
      id,
      fromStatuses,
      toStatus,
      historyEntry,
      event,
    )
  }

  addAssignedMember(id: string, memberId: string) {
    return this.delegate.addAssignedMember(id, memberId)
  }

  removeAssignedMember(id: string, memberId: string) {
    return this.delegate.removeAssignedMember(id, memberId)
  }

  listAgents(filter: AgentListFilter) {
    return this.delegate.listAgents(filter)
  }
}

export const agentRepository = new DelegatingAgentRepository()

export const memberDirectory = new HttpMemberDirectory()

export async function initAgentRepository() {
  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI is required for agent persistence')
  }
  await connectMongo()
  agentRepository.setDelegate(new MongoAgentRepository(fieldCipher))
}
