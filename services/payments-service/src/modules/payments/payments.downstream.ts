import {
  coverageSchema,
  type Coverage,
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
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(env.DOWNSTREAM_TIMEOUT_MS),
  })

  if (!response.ok) {
    throw new DownstreamError(service, response.status)
  }

  return response.json() as Promise<unknown>
}

interface CoverageGateway {
  getCoverage(accessToken: string, coverageId: string): Promise<Coverage | undefined>
}

class HttpCoverageGateway implements CoverageGateway {
  async getCoverage(accessToken: string, coverageId: string) {
    try {
      const body = await fetchJson(
        'coverage-service',
        `${env.COVERAGE_SERVICE_URL}/api/v1/coverage/${encodeURIComponent(coverageId)}`,
        accessToken,
      )
      const parsed = coverageSchema.safeParse(body)
      return parsed.success ? parsed.data : undefined
    } catch (error) {
      if (error instanceof DownstreamError && error.status === 404) return undefined
      throw error
    }
  }
}

export const coverageGateway = new HttpCoverageGateway()
