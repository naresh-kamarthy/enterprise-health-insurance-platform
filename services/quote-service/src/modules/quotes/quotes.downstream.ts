import {
  agentSchema,
  dependentsResponseSchema,
  healthPlanProductSchema,
  memberProfileSchema,
  myAgentAssignmentResponseSchema,
  planVersionSchema,
  planVersionsResponseSchema,
  type Agent,
  type AgentDirectorySummary,
  type Dependent,
  type MemberProfile,
  type PlanVersion,
  type PlanVersionStatus,
  type HealthPlanProduct,
} from '@ehim/contracts'
import { env } from '../../config/env.ts'

export class DownstreamError extends Error {
  readonly service: string
  readonly status: number

  constructor(service: string, status: number) {
    super(`${service} request failed with status ${status}`)
    this.name = 'DownstreamError'
    this.service = service
    this.status = status
  }
}

async function fetchJson(service: string, url: string, accessToken: string) {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(env.DOWNSTREAM_TIMEOUT_MS),
  })

  if (!response.ok) {
    throw new DownstreamError(service, response.status)
  }

  return response.json() as Promise<unknown>
}

export interface MemberDirectory {
  getMyProfile(accessToken: string): Promise<MemberProfile | undefined>
  listMyDependents(accessToken: string): Promise<Dependent[]>
  getProfile(accessToken: string, memberId: string): Promise<MemberProfile | undefined>
  listDependents(accessToken: string, memberId: string): Promise<Dependent[]>
}

export interface PlanCatalog {
  getProduct(accessToken: string, productId: string): Promise<HealthPlanProduct | undefined>
  listPlanVersions(
    accessToken: string,
    productId: string,
    status?: PlanVersionStatus,
  ): Promise<PlanVersion[]>
  getPlanVersion(
    accessToken: string,
    productId: string,
    versionId: string,
  ): Promise<PlanVersion | undefined>
}

export class HttpMemberDirectory implements MemberDirectory {
  async getMyProfile(accessToken: string) {
    const body = await fetchJson(
      'member-service',
      `${env.MEMBER_SERVICE_URL}/api/v1/members/me`,
      accessToken,
    )
    const parsed = memberProfileSchema.safeParse(body)
    return parsed.success ? parsed.data : undefined
  }

  async listMyDependents(accessToken: string) {
    const body = await fetchJson(
      'member-service',
      `${env.MEMBER_SERVICE_URL}/api/v1/members/me/dependents`,
      accessToken,
    )
    const parsed = dependentsResponseSchema.safeParse(body)
    return parsed.success ? parsed.data.dependents : []
  }

  async getProfile(accessToken: string, memberId: string) {
    try {
      const body = await fetchJson(
        'member-service',
        `${env.MEMBER_SERVICE_URL}/api/v1/members/${encodeURIComponent(memberId)}`,
        accessToken,
      )
      const parsed = memberProfileSchema.safeParse(body)
      return parsed.success ? parsed.data : undefined
    } catch (error) {
      if (error instanceof DownstreamError && error.status === 404) return undefined
      if (error instanceof DownstreamError && error.status === 403) return undefined
      throw error
    }
  }

  async listDependents(accessToken: string, memberId: string) {
    try {
      const body = await fetchJson(
        'member-service',
        `${env.MEMBER_SERVICE_URL}/api/v1/members/${encodeURIComponent(memberId)}/dependents`,
        accessToken,
      )
      const parsed = dependentsResponseSchema.safeParse(body)
      return parsed.success ? parsed.data.dependents : []
    } catch (error) {
      if (error instanceof DownstreamError && error.status === 404) return []
      throw error
    }
  }
}

export interface AgentDirectory {
  getAgent(accessToken: string, agentId: string): Promise<Agent | undefined>
  getMyAgent(accessToken: string): Promise<Agent | undefined>
  getMyAssignment(accessToken: string): Promise<AgentDirectorySummary | null>
}

export class HttpAgentDirectory implements AgentDirectory {
  async getAgent(accessToken: string, agentId: string) {
    try {
      const body = await fetchJson(
        'agent-service',
        `${env.AGENT_SERVICE_URL}/api/v1/agents/${encodeURIComponent(agentId)}`,
        accessToken,
      )
      const parsed = agentSchema.safeParse(body)
      return parsed.success ? parsed.data : undefined
    } catch (error) {
      if (error instanceof DownstreamError && error.status === 404) return undefined
      if (error instanceof DownstreamError && error.status === 403) return undefined
      throw error
    }
  }

  async getMyAgent(accessToken: string) {
    try {
      const body = await fetchJson(
        'agent-service',
        `${env.AGENT_SERVICE_URL}/api/v1/agents/me`,
        accessToken,
      )
      const parsed = agentSchema.safeParse(body)
      return parsed.success ? parsed.data : undefined
    } catch (error) {
      if (error instanceof DownstreamError && error.status === 404) return undefined
      if (error instanceof DownstreamError && error.status === 403) return undefined
      throw error
    }
  }

  async getMyAssignment(accessToken: string) {
    try {
      const body = await fetchJson(
        'agent-service',
        `${env.AGENT_SERVICE_URL}/api/v1/agents/assignments/me`,
        accessToken,
      )
      const parsed = myAgentAssignmentResponseSchema.safeParse(body)
      return parsed.success ? (parsed.data.agent ?? null) : null
    } catch (error) {
      if (error instanceof DownstreamError && error.status === 404) return null
      if (error instanceof DownstreamError && error.status === 403) return null
      throw error
    }
  }
}

export class HttpPlanCatalog implements PlanCatalog {
  async getProduct(accessToken: string, productId: string) {
    try {
      const body = await fetchJson(
        'product-service',
        `${env.PRODUCT_SERVICE_URL}/api/v1/products/${encodeURIComponent(productId)}`,
        accessToken,
      )
      const parsed = healthPlanProductSchema.safeParse(body)
      return parsed.success ? parsed.data : undefined
    } catch (error) {
      if (error instanceof DownstreamError && error.status === 404) return undefined
      throw error
    }
  }

  async listPlanVersions(accessToken: string, productId: string, status?: PlanVersionStatus) {
    const query = status ? `?status=${status}` : ''
    const body = await fetchJson(
      'product-service',
      `${env.PRODUCT_SERVICE_URL}/api/v1/products/${encodeURIComponent(productId)}/versions${query}`,
      accessToken,
    )
    const parsed = planVersionsResponseSchema.safeParse(body)
    return parsed.success ? parsed.data.versions : []
  }

  async getPlanVersion(accessToken: string, productId: string, versionId: string) {
    try {
      const body = await fetchJson(
        'product-service',
        `${env.PRODUCT_SERVICE_URL}/api/v1/products/${encodeURIComponent(productId)}/versions/${encodeURIComponent(versionId)}`,
        accessToken,
      )
      const parsed = planVersionSchema.safeParse(body)
      return parsed.success ? parsed.data : undefined
    } catch (error) {
      if (error instanceof DownstreamError && error.status === 404) return undefined
      throw error
    }
  }
}
