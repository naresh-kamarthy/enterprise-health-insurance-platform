import type {
  AgentStatus,
  IntakeStatusHistoryEntry,
} from '@ehim/contracts'

export type AgentRecord = {
  id: string
  reference: string
  userId: string | null
  fullName: string
  email: string | null
  phone: string | null
  agencyId: string | null
  parentAgentId: string | null
  licenseNumber: string
  licenseExpiry: string | null
  status: AgentStatus
  territory: string | null
  productIds: string[]
  assignedMemberIds: string[]
  statusHistory: IntakeStatusHistoryEntry[]
  createdBy: string
  idempotencyKey: string
  createdAt: Date
  updatedAt: Date
}

export type CreateAgentInput = {
  userId: string | null
  fullName: string
  email: string | null
  phone: string | null
  agencyId: string | null
  parentAgentId: string | null
  licenseNumber: string
  licenseExpiry: string | null
  territory: string | null
  productIds: string[]
  createdBy: string
  idempotencyKey: string
}

export type UpdateAgentInput = Partial<{
  userId: string | null
  fullName: string
  email: string | null
  phone: string | null
  agencyId: string | null
  parentAgentId: string | null
  licenseNumber: string
  licenseExpiry: string | null
  territory: string | null
  productIds: string[]
}>

export type AgentListFilter = {
  status?: AgentStatus
  agencyId?: string
  parentAgentId?: string
  userId?: string
  limit: number
}

export type AgentEventType = 'agents.agent.updated'

export type AgentEventRecord = {
  id: string
  type: AgentEventType
  agentId: string
  reference: string
  status: AgentStatus
  agencyId: string | null
  parentAgentId: string | null
  occurredAt: Date
}
