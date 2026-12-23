import {
  coverageOpenIntakeSchema,
  memberProfileSchema,
  premiumRatingSchema,
  quoteSchema,
  type CoverageOpenIntake,
  type MemberProfile,
  type PremiumRating,
  type Quote,
  type RateQuoteRequest,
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

async function fetchJson(service: string, url: string, accessToken: string, init?: RequestInit) {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
    },
    signal: AbortSignal.timeout(env.DOWNSTREAM_TIMEOUT_MS),
  })

  if (!response.ok) {
    throw new DownstreamError(service, response.status)
  }

  return response.json() as Promise<unknown>
}

export interface MemberDirectory {
  getMyProfile(accessToken: string): Promise<MemberProfile | undefined>
}

export interface QuoteGateway {
  getQuote(accessToken: string, quoteId: string): Promise<Quote | undefined>
  acceptQuote(accessToken: string, quoteId: string): Promise<void>
  rateMembers(accessToken: string, input: RateQuoteRequest): Promise<PremiumRating>
}

export class HttpMemberDirectory implements MemberDirectory {
  async getMyProfile(accessToken: string) {
    try {
      const body = await fetchJson(
        'member-service',
        `${env.MEMBER_SERVICE_URL}/api/v1/members/me`,
        accessToken,
      )
      const parsed = memberProfileSchema.safeParse(body)
      return parsed.success ? parsed.data : undefined
    } catch (error) {
      if (error instanceof DownstreamError && error.status === 404) return undefined
      throw error
    }
  }
}

export interface ClaimsIntake {
  getOpenIntake(
    accessToken: string,
    coverageId: string,
  ): Promise<CoverageOpenIntake | undefined>
}

export class HttpClaimsIntake implements ClaimsIntake {
  async getOpenIntake(accessToken: string, coverageId: string) {
    try {
      const body = await fetchJson(
        'claims-service',
        `${env.CLAIMS_SERVICE_URL}/api/v1/claims/coverages/${encodeURIComponent(coverageId)}/open-intake`,
        accessToken,
      )
      const parsed = coverageOpenIntakeSchema.safeParse(body)
      return parsed.success ? parsed.data : undefined
    } catch (error) {
      if (error instanceof DownstreamError && error.status === 404) return undefined
      throw error
    }
  }
}

export class HttpQuoteGateway implements QuoteGateway {
  async getQuote(accessToken: string, quoteId: string) {
    try {
      const body = await fetchJson(
        'quote-service',
        `${env.QUOTE_SERVICE_URL}/api/v1/quotes/${encodeURIComponent(quoteId)}`,
        accessToken,
      )
      const parsed = quoteSchema.safeParse(body)
      return parsed.success ? parsed.data : undefined
    } catch (error) {
      if (error instanceof DownstreamError && error.status === 404) return undefined
      throw error
    }
  }

  async acceptQuote(accessToken: string, quoteId: string) {
    await fetchJson(
      'quote-service',
      `${env.QUOTE_SERVICE_URL}/api/v1/quotes/${encodeURIComponent(quoteId)}/accept`,
      accessToken,
      { method: 'POST' },
    )
  }

  async rateMembers(accessToken: string, input: RateQuoteRequest) {
    const body = await fetchJson(
      'quote-service',
      `${env.QUOTE_SERVICE_URL}/api/v1/quotes/rate`,
      accessToken,
      { method: 'POST', body: JSON.stringify(input) },
    )
    const parsed = premiumRatingSchema.safeParse(body)
    if (!parsed.success) {
      throw new DownstreamError('quote-service', 502)
    }
    return parsed.data
  }
}
