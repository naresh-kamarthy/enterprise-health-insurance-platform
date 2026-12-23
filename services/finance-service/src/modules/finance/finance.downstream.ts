import { agentSchema, type Agent } from '@ehim/contracts'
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

interface AgentDirectory {
  getMyAgent(accessToken: string): Promise<Agent | undefined>
}

export class HttpAgentDirectory implements AgentDirectory {
  async getMyAgent(accessToken: string) {
    const response = await fetch(`${env.AGENT_SERVICE_URL}/api/v1/agents/me`, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(env.DOWNSTREAM_TIMEOUT_MS),
    })

    if (response.status === 404 || response.status === 403) return undefined
    if (!response.ok) throw new DownstreamError('agent-service', response.status)

    const parsed = agentSchema.safeParse(await response.json())
    return parsed.success ? parsed.data : undefined
  }
}
