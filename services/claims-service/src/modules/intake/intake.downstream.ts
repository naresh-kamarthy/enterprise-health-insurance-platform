import {
  coverageSchema,
  dependentsResponseSchema,
  healthPlanProductSchema,
  memberProfileSchema,
  planVersionSchema,
  providerSchema,
  type Coverage,
  type Dependent,
  type HealthPlanProduct,
  type MemberProfile,
  type PlanVersion,
  type Provider,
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

/**
 * Fetch JSON from a downstream service with the given access token.
 * Throws a DownstreamError if the response is not ok.
 */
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

export interface CoverageGateway {
  getCoverage(accessToken: string, coverageId: string): Promise<Coverage | undefined>
}

export interface ProviderDirectory {
  getMyProvider(accessToken: string): Promise<Provider | undefined>
  getProvider(accessToken: string, providerId: string): Promise<Provider | undefined>
}

export interface ProductCatalog {
  getPlanVersion(
    accessToken: string,
    productId: string,
    versionId: string,
  ): Promise<PlanVersion | undefined>
  getProduct(accessToken: string, productId: string): Promise<HealthPlanProduct | undefined>
}

export class HttpCoverageGateway implements CoverageGateway {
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

export class HttpProviderDirectory implements ProviderDirectory {
  async getMyProvider(accessToken: string) {
    try {
      const body = await fetchJson(
        'provider-service',
        `${env.PROVIDER_SERVICE_URL}/api/v1/providers/me`,
        accessToken,
      )
      const parsed = providerSchema.safeParse(body)
      return parsed.success ? parsed.data : undefined
    } catch (error) {
      if (error instanceof DownstreamError && error.status === 404) return undefined
      throw error
    }
  }

  async getProvider(accessToken: string, providerId: string) {
    try {
      const body = await fetchJson(
        'provider-service',
        `${env.PROVIDER_SERVICE_URL}/api/v1/providers/${encodeURIComponent(providerId)}`,
        accessToken,
      )
      const parsed = providerSchema.safeParse(body)
      return parsed.success ? parsed.data : undefined
    } catch (error) {
      if (error instanceof DownstreamError && error.status === 404) return undefined
      throw error
    }
  }
}

export class HttpProductCatalog implements ProductCatalog {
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
}

export interface MemberDirectory {
  getMyMemberProfile(accessToken: string): Promise<MemberProfile | undefined>
  getMyDependents(accessToken: string): Promise<Dependent[]>
}

export class HttpMemberDirectory implements MemberDirectory {
  async getMyMemberProfile(accessToken: string) {
    try {
      const body = await fetchJson(
        'member-service',
        `${env.MEMBER_SERVICE_URL}/api/v1/members/me`,
        accessToken,
      )
      const parsed = memberProfileSchema.safeParse(body)
      return parsed.success ? parsed.data : undefined
    } catch (error) {
      if (error instanceof DownstreamError && (error.status === 404 || error.status === 403)) {
        return undefined
      }
      throw error
    }
  }

  async getMyDependents(accessToken: string) {
    try {
      const body = await fetchJson(
        'member-service',
        `${env.MEMBER_SERVICE_URL}/api/v1/members/me/dependents`,
        accessToken,
      )
      const parsed = dependentsResponseSchema.safeParse(body)
      return parsed.success ? parsed.data.dependents : []
    } catch (error) {
      if (error instanceof DownstreamError && (error.status === 404 || error.status === 403)) {
        return []
      }
      throw error
    }
  }
}
