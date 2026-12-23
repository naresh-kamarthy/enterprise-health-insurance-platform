import {
  createQuoteRequestSchema,
  dependentsResponseSchema,
  memberProfileSchema,
  planVersionsResponseSchema,
  productsResponseSchema,
  quoteSchema,
  quotesResponseSchema,
  type CreateQuoteRequest,
  type Dependent,
  type HealthPlanProduct,
  type MemberProfile,
  type PlanVersion,
  type Quote,
} from '@ehim/contracts'
import { fetchAuthorizedJson } from '@/shared/lib/http'

export async function fetchActiveProducts(): Promise<HealthPlanProduct[]> {
  const body = await fetchAuthorizedJson('/api/v1/products?status=ACTIVE')
  return productsResponseSchema.parse(body).products
}

export async function fetchActivePlanVersions(productId: string): Promise<PlanVersion[]> {
  const body = await fetchAuthorizedJson(
    `/api/v1/products/${encodeURIComponent(productId)}/versions?status=ACTIVE`,
  )
  return planVersionsResponseSchema.parse(body).versions
}

export async function fetchMyProfile(): Promise<MemberProfile> {
  const body = await fetchAuthorizedJson('/api/v1/members/me')
  return memberProfileSchema.parse(body)
}

export async function fetchMyDependents(): Promise<Dependent[]> {
  const body = await fetchAuthorizedJson('/api/v1/members/me/dependents')
  return dependentsResponseSchema.parse(body).dependents.filter(
    (dependent) => dependent.status === 'ACTIVE',
  )
}

export async function createQuote(input: CreateQuoteRequest): Promise<Quote> {
  const parsed = createQuoteRequestSchema.parse(input)
  const body = await fetchAuthorizedJson('/api/v1/quotes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(parsed),
  })
  return quoteSchema.parse(body)
}

export async function fetchQuotes(): Promise<Quote[]> {
  const body = await fetchAuthorizedJson('/api/v1/quotes')
  return quotesResponseSchema.parse(body).quotes
}

export async function fetchQuote(quoteId: string): Promise<Quote> {
  const body = await fetchAuthorizedJson(`/api/v1/quotes/${encodeURIComponent(quoteId)}`)
  return quoteSchema.parse(body)
}
