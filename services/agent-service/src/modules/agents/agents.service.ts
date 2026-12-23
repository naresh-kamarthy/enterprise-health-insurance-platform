import type {
  Agent,
  AgentDirectorySummary,
  AgentQuery,
  AgentStatus,
  CreateAgentRequest,
  MyAgentAssignmentResponse,
  Principal,
  UpdateAgentRequest,
  UpdateAgentStatusRequest,
} from '@ehim/contracts'
import { AGENT_STATUS_TRANSITIONS, isAgentLicenseExpired } from '@ehim/contracts'
import { agentRepository, memberDirectory } from './agents.container.ts'
import type {
  AgentEventRecord,
  AgentRecord,
} from './agents.types.ts'

const ADMIN_ROLES = ['PLATFORM_ADMIN'] as const
const READ_ROLES = ['PLATFORM_ADMIN'] as const

const DEFAULT_LIST_LIMIT = 50

/**
 * Returns true if the principal has any of the specified roles.
 */
function hasAnyRole(principal: Principal, roles: readonly string[]) {
  return principal.roles.some((role) => roles.includes(role))
}

function toIso(date: Date) {
  return date.toISOString()
}
/**
 * Converts an AgentRecord to an Agent response object.
 */
function toAgentResponse(record: AgentRecord): Agent {
  return {
    id: record.id,
    reference: record.reference,
    userId: record.userId,
    fullName: record.fullName,
    email: record.email,
    phone: record.phone,
    agencyId: record.agencyId,
    parentAgentId: record.parentAgentId,
    licenseNumber: record.licenseNumber,
    licenseExpiry: record.licenseExpiry,
    licenseExpired: isAgentLicenseExpired(record.licenseExpiry),
    status: record.status,
    territory: record.territory,
    productIds: record.productIds,
    assignedMemberIds: record.assignedMemberIds,
    statusHistory: record.statusHistory,
    createdBy: record.createdBy,
    createdAt: toIso(record.createdAt),
    updatedAt: toIso(record.updatedAt),
  }
}

/**
 * Creates an AgentEventRecord from an AgentRecord for event publishing.
 */
function agentEvent(record: AgentRecord): Omit<AgentEventRecord, 'id' | 'occurredAt'> {
  return {
    type: 'agents.agent.updated',
    agentId: record.id,
    reference: record.reference,
    status: record.status,
    agencyId: record.agencyId,
    parentAgentId: record.parentAgentId,
  }
}

type AgentMutationResult =
  | { ok: true; agent: Agent }
  | { ok: false; reason: string }

/**
 * Creates a new agent.
 * Returns the created agent, or an error reason if creation failed.
 */
export async function createAgent(
  principal: Principal,
  idempotencyKey: string,
  input: CreateAgentRequest,
): Promise<
  | { ok: true; agent: Agent; replayed: boolean }
  | {
      ok: false
      reason:
        | 'FORBIDDEN'
        | 'DUPLICATE_USER'
        | 'DUPLICATE_AGENT'
        | 'PARENT_NOT_FOUND'
        | 'AGENCY_MISMATCH'
    }
> {
  if (!hasAnyRole(principal, ADMIN_ROLES)) return { ok: false, reason: 'FORBIDDEN' }

  const replayed = await agentRepository.findAgentByIdempotencyKey(
    principal.subject,
    idempotencyKey,
  )
  if (replayed) {
    return { ok: true, agent: toAgentResponse(replayed), replayed: true }
  }

  if (input.userId) {
    const existing = await agentRepository.findAgentByUserId(input.userId)
    if (existing) return { ok: false, reason: 'DUPLICATE_USER' }
  }
  if (input.parentAgentId) {
    const parent = await agentRepository.findAgentById(input.parentAgentId)
    if (!parent) return { ok: false, reason: 'PARENT_NOT_FOUND' }
    if (input.agencyId && parent.agencyId && parent.agencyId !== input.agencyId) {
      return { ok: false, reason: 'AGENCY_MISMATCH' }
    }
  }

  try {
    const created = await agentRepository.createAgentWithOutbox(
      {
        userId: input.userId ?? null,
        fullName: input.fullName,
        email: input.email ?? null,
        phone: input.phone ?? null,
        agencyId: input.agencyId ?? null,
        parentAgentId: input.parentAgentId ?? null,
        licenseNumber: input.licenseNumber,
        licenseExpiry: input.licenseExpiry ?? null,
        territory: input.territory ?? null,
        productIds: input.productIds ?? [],
        createdBy: principal.subject,
        idempotencyKey,
      },
      {
        type: 'agents.agent.updated',
        agentId: '',
        reference: '',
        status: 'PENDING',
        agencyId: input.agencyId ?? null,
        parentAgentId: input.parentAgentId ?? null,
      },
    )
    return { ok: true, agent: toAgentResponse(created), replayed: false }
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      (error as { code?: number }).code === 11000
    ) {
      const byKey = await agentRepository.findAgentByIdempotencyKey(
        principal.subject,
        idempotencyKey,
      )
      if (byKey) {
        return { ok: true, agent: toAgentResponse(byKey), replayed: true }
      }
      return { ok: false, reason: 'DUPLICATE_USER' }
    }
    throw error
  }
}

/**
 * Lists agents based on the provided query.
 * Returns an array of agents or undefined if the principal lacks permission.
 */
export async function listAgents(
  principal: Principal,
  query: AgentQuery,
): Promise<Agent[] | undefined> {
  if (!hasAnyRole(principal, READ_ROLES)) {
    // AGENT principals only ever see their own profile.
    if (!principal.roles.includes('AGENT')) return undefined
    const own = await agentRepository.findAgentByUserId(principal.subject)
    return own ? [toAgentResponse(own)] : []
  }

  const records = await agentRepository.listAgents({
    ...(query.status ? { status: query.status } : {}),
    ...(query.agencyId ? { agencyId: query.agencyId } : {}),
    ...(query.parentAgentId ? { parentAgentId: query.parentAgentId } : {}),
    limit: query.limit ?? DEFAULT_LIST_LIMIT,
  })
  return records.map(toAgentResponse)
}

/**
 * Retrieves a specific agent by ID.
 * Returns the agent, 'FORBIDDEN' if access is denied, or undefined if not found.
 */
export async function getAgent(
  principal: Principal,
  agentId: string,
): Promise<Agent | 'FORBIDDEN' | undefined> {
  const record = await agentRepository.findAgentById(agentId)
  if (!record) return undefined
  if (hasAnyRole(principal, READ_ROLES)) return toAgentResponse(record)
  if (
    principal.roles.includes('AGENT') &&
    record.userId === principal.subject
  ) {
    return toAgentResponse(record)
  }
  return 'FORBIDDEN'
}

/**
 * Retrieves the agent profile linked to the authenticated principal.
 * Returns the agent or undefined if not found or if the principal is not an agent.
 */
export async function getOwnAgent(
  principal: Principal,
): Promise<Agent | undefined> {
  if (!principal.roles.includes('AGENT')) return undefined
  const record = await agentRepository.findAgentByUserId(principal.subject)
  return record ? toAgentResponse(record) : undefined
}

function toAssignmentSummary(record: AgentRecord): AgentDirectorySummary {
  return {
    id: record.id,
    userId: record.userId,
    fullName: record.fullName,
    email: record.email,
    phone: record.phone,
    agencyId: record.agencyId,
    status: record.status,
    licenseExpired: isAgentLicenseExpired(record.licenseExpiry),
  }
}

/**
 * Resolves the agent assignment visible to the caller. Policyholders get the
 * agent their member profile is assigned to; agents get their own profile.
 * Returns null fields when no assignment exists.
 */
export async function getMyAssignment(
  principal: Principal,
  accessToken: string,
): Promise<MyAgentAssignmentResponse> {
  if (principal.roles.includes('AGENT')) {
    const own = await agentRepository.findAgentByUserId(principal.subject)
    return { memberId: null, agent: own ? toAssignmentSummary(own) : null }
  }
  if (!principal.roles.includes('POLICYHOLDER')) {
    return { memberId: null, agent: null }
  }

  const profile = await memberDirectory.getMyProfile(accessToken)
  if (!profile) return { memberId: null, agent: null }

  const record = await agentRepository.findAgentByAssignedMemberId(profile.id)
  return { memberId: profile.id, agent: record ? toAssignmentSummary(record) : null }
}

/**
 * Updates an existing agent's details.
 * Returns the updated agent or an error reason if the update failed.
 */
export async function updateAgent(
  principal: Principal,
  agentId: string,
  input: UpdateAgentRequest,
): Promise<AgentMutationResult> {
  if (!hasAnyRole(principal, ADMIN_ROLES)) return { ok: false, reason: 'FORBIDDEN' }

  const record = await agentRepository.findAgentById(agentId)
  if (!record) return { ok: false, reason: 'NOT_FOUND' }

  if (input.userId && input.userId !== record.userId) {
    const existing = await agentRepository.findAgentByUserId(input.userId)
    if (existing && existing.id !== agentId) {
      return { ok: false, reason: 'DUPLICATE_USER' }
    }
  }
  if (input.parentAgentId && input.parentAgentId !== record.parentAgentId) {
    if (input.parentAgentId === agentId) {
      return { ok: false, reason: 'INVALID_PARENT' }
    }
    const parent = await agentRepository.findAgentById(input.parentAgentId)
    if (!parent) return { ok: false, reason: 'PARENT_NOT_FOUND' }
  }

  const patch: Parameters<typeof agentRepository.updateAgent>[1] = {}
  if (input.userId !== undefined) patch.userId = input.userId
  if (input.fullName !== undefined) patch.fullName = input.fullName
  if (input.email !== undefined) patch.email = input.email
  if (input.phone !== undefined) patch.phone = input.phone
  if (input.agencyId !== undefined) patch.agencyId = input.agencyId
  if (input.parentAgentId !== undefined) patch.parentAgentId = input.parentAgentId
  if (input.licenseNumber !== undefined) patch.licenseNumber = input.licenseNumber
  if (input.licenseExpiry !== undefined) patch.licenseExpiry = input.licenseExpiry
  if (input.territory !== undefined) patch.territory = input.territory
  if (input.productIds !== undefined) patch.productIds = input.productIds

  const updated = await agentRepository.updateAgent(agentId, patch)
  if (!updated) return { ok: false, reason: 'NOT_FOUND' }
  return { ok: true, agent: toAgentResponse(updated) }
}

/**
 * Updates the status of an existing agent.
 * Returns the updated agent or an error reason if the update failed.
 */
export async function updateAgentStatus(
  principal: Principal,
  agentId: string,
  input: UpdateAgentStatusRequest,
): Promise<AgentMutationResult> {
  if (!hasAnyRole(principal, ADMIN_ROLES)) return { ok: false, reason: 'FORBIDDEN' }

  const record = await agentRepository.findAgentById(agentId)
  if (!record) return { ok: false, reason: 'NOT_FOUND' }

  const allowed = AGENT_STATUS_TRANSITIONS[record.status as AgentStatus] ?? []
  if (!allowed.includes(input.status)) {
    return { ok: false, reason: 'INVALID_TRANSITION' }
  }
  if (input.status === 'ACTIVE' && isAgentLicenseExpired(record.licenseExpiry)) {
    return { ok: false, reason: 'LICENSE_EXPIRED' }
  }

  const updated = await agentRepository.transitionAgentStatus(
    agentId,
    [record.status],
    input.status,
    {
      status: input.status,
      changedAt: new Date(),
      changedBy: principal.subject,
      note: input.note ?? null,
    },
    agentEvent({ ...record, status: input.status }),
  )
  if (!updated) return { ok: false, reason: 'INVALID_TRANSITION' }
  return { ok: true, agent: toAgentResponse(updated) }
}

/**
 * Assigns a member to an agent.
 * Returns the updated agent or an error reason if the assignment failed.
 */
export async function assignAgentMember(
  principal: Principal,
  agentId: string,
  memberId: string,
): Promise<AgentMutationResult> {
  if (!hasAnyRole(principal, ADMIN_ROLES)) return { ok: false, reason: 'FORBIDDEN' }

  const record = await agentRepository.findAgentById(agentId)
  if (!record) return { ok: false, reason: 'NOT_FOUND' }
  if (record.status === 'TERMINATED') {
    return { ok: false, reason: 'AGENT_TERMINATED' }
  }
  if (isAgentLicenseExpired(record.licenseExpiry)) {
    return { ok: false, reason: 'LICENSE_EXPIRED' }
  }
  if (record.assignedMemberIds.includes(memberId)) {
    return { ok: true, agent: toAgentResponse(record) }
  }

  // A member may only be assigned to one agent at a time.
  const holders = await agentRepository.listAgents({ limit: 200 })
  const conflict = holders.find(
    (agent) => agent.id !== agentId && agent.assignedMemberIds.includes(memberId),
  )
  if (conflict) return { ok: false, reason: 'MEMBER_ALREADY_ASSIGNED' }

  const updated = await agentRepository.addAssignedMember(agentId, memberId)
  if (!updated) return { ok: false, reason: 'NOT_FOUND' }
  return { ok: true, agent: toAgentResponse(updated) }
}

/**
 * Unassigns a member from an agent.
 * Returns the updated agent or an error reason if the unassignment failed.
 */
export async function unassignAgentMember(
  principal: Principal,
  agentId: string,
  memberId: string,
): Promise<AgentMutationResult> {
  if (!hasAnyRole(principal, ADMIN_ROLES)) return { ok: false, reason: 'FORBIDDEN' }

  const record = await agentRepository.findAgentById(agentId)
  if (!record) return { ok: false, reason: 'NOT_FOUND' }
  if (!record.assignedMemberIds.includes(memberId)) {
    return { ok: false, reason: 'MEMBER_NOT_ASSIGNED' }
  }

  const updated = await agentRepository.removeAssignedMember(agentId, memberId)
  if (!updated) return { ok: false, reason: 'NOT_FOUND' }
  return { ok: true, agent: toAgentResponse(updated) }
}
