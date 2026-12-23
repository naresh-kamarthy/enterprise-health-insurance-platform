import {
  agentSchema,
  agentsResponseSchema,
  assignAgentMemberRequestSchema,
  createAgentRequestSchema,
  myAgentAssignmentResponseSchema,
  updateAgentRequestSchema,
  updateAgentStatusRequestSchema,
  type Agent,
  type AgentStatus,
  type AssignAgentMemberRequest,
  type CreateAgentRequest,
  type MyAgentAssignmentResponse,
  type UpdateAgentRequest,
  type UpdateAgentStatusRequest,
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

export async function listAgents(options?: {
  status?: AgentStatus | undefined
  agencyId?: string | undefined
  parentAgentId?: string | undefined
  limit?: number | undefined
}): Promise<Agent[]> {
  const body = await fetchAuthorizedJson(
    `/api/v1/agents${toQuery({
      status: options?.status,
      agencyId: options?.agencyId,
      parentAgentId: options?.parentAgentId,
      limit: options?.limit,
    })}`,
  )
  return agentsResponseSchema.parse(body).agents
}

export async function getMyAgent(): Promise<Agent> {
  const body = await fetchAuthorizedJson('/api/v1/agents/me')
  return agentSchema.parse(body)
}

export async function fetchMyAgentAssignment(): Promise<MyAgentAssignmentResponse> {
  const body = await fetchAuthorizedJson('/api/v1/agents/assignments/me')
  return myAgentAssignmentResponseSchema.parse(body)
}

export async function createAgent(input: CreateAgentRequest): Promise<Agent> {
  const body = await fetchAuthorizedJson('/api/v1/agents', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': crypto.randomUUID(),
    },
    body: JSON.stringify(createAgentRequestSchema.parse(input)),
  })
  return agentSchema.parse(body)
}

export async function updateAgent(agentId: string, input: UpdateAgentRequest): Promise<Agent> {
  const body = await fetchAuthorizedJson(`/api/v1/agents/${encodeURIComponent(agentId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updateAgentRequestSchema.parse(input)),
  })
  return agentSchema.parse(body)
}

export async function updateAgentStatus(
  agentId: string,
  input: UpdateAgentStatusRequest,
): Promise<Agent> {
  const body = await fetchAuthorizedJson(
    `/api/v1/agents/${encodeURIComponent(agentId)}/status`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updateAgentStatusRequestSchema.parse(input)),
    },
  )
  return agentSchema.parse(body)
}

export async function assignAgentMember(
  agentId: string,
  input: AssignAgentMemberRequest,
): Promise<Agent> {
  const body = await fetchAuthorizedJson(
    `/api/v1/agents/${encodeURIComponent(agentId)}/assignments`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(assignAgentMemberRequestSchema.parse(input)),
    },
  )
  return agentSchema.parse(body)
}

export async function unassignAgentMember(agentId: string, memberId: string): Promise<Agent> {
  const body = await fetchAuthorizedJson(
    `/api/v1/agents/${encodeURIComponent(agentId)}/assignments/${encodeURIComponent(memberId)}`,
    { method: 'DELETE' },
  )
  return agentSchema.parse(body)
}
