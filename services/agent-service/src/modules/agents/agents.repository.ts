import type {
  AgentEventRecord,
  AgentListFilter,
  AgentRecord,
  CreateAgentInput,
  UpdateAgentInput,
} from './agents.types.ts'

export interface AgentRepository {
  createAgentWithOutbox(
    input: CreateAgentInput,
    event: Omit<AgentEventRecord, 'id' | 'occurredAt'>,
  ): Promise<AgentRecord>

  findAgentById(id: string): Promise<AgentRecord | undefined>

  findAgentByIdempotencyKey(
    createdBy: string,
    key: string,
  ): Promise<AgentRecord | undefined>

  findAgentByUserId(userId: string): Promise<AgentRecord | undefined>

  findAgentByAssignedMemberId(memberId: string): Promise<AgentRecord | undefined>

  updateAgent(
    id: string,
    patch: UpdateAgentInput,
  ): Promise<AgentRecord | undefined>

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
  ): Promise<AgentRecord | undefined>

  addAssignedMember(
    id: string,
    memberId: string,
  ): Promise<AgentRecord | undefined>

  removeAssignedMember(
    id: string,
    memberId: string,
  ): Promise<AgentRecord | undefined>

  listAgents(filter: AgentListFilter): Promise<AgentRecord[]>
}
