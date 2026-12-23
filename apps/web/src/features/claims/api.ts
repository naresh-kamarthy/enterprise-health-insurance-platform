import {
  adjudicateQueueRequestSchema,
  claimAdjudicationRequestSchema,
  claimAdjudicationResultSchema,
  claimDecisionRequestSchema,
  claimSchema,
  claimsResponseSchema,
  coverageClaimSummarySchema,
  createClaimRequestSchema,
  createPriorAuthorizationRequestSchema,
  priorAuthorizationDecisionRequestSchema,
  priorAuthorizationSchema,
  priorAuthorizationsResponseSchema,
  reviewQueueResponseSchema,
  type Claim,
  type ClaimAdjudicationResult,
  type ClaimDecisionRequest,
  type CoverageClaimSummary,
  type CreateClaimRequest,
  type CreatePriorAuthorizationRequest,
  type PriorAuthorization,
  type PriorAuthorizationDecisionRequest,
  type ReviewQueueResponse,
} from '@ehim/contracts'
import { fetchAuthorizedJson } from '@/shared/lib/http'

export async function fetchMyPriorAuthorizations(): Promise<PriorAuthorization[]> {
  const body = await fetchAuthorizedJson('/api/v1/prior-authorizations')
  return priorAuthorizationsResponseSchema.parse(body).priorAuthorizations
}

export async function fetchMyClaims(): Promise<Claim[]> {
  const body = await fetchAuthorizedJson('/api/v1/claims')
  return claimsResponseSchema.parse(body).claims
}

export async function submitPriorAuthorization(
  input: CreatePriorAuthorizationRequest,
): Promise<PriorAuthorization> {
  const body = await fetchAuthorizedJson('/api/v1/prior-authorizations', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': crypto.randomUUID(),
    },
    body: JSON.stringify(createPriorAuthorizationRequestSchema.parse(input)),
  })
  return priorAuthorizationSchema.parse(body)
}

export async function registerClaim(input: CreateClaimRequest): Promise<Claim> {
  const body = await fetchAuthorizedJson('/api/v1/claims', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': crypto.randomUUID(),
    },
    body: JSON.stringify(createClaimRequestSchema.parse(input)),
  })
  return claimSchema.parse(body)
}

export async function fetchCoverageClaimSummary(
  coverageId: string,
): Promise<CoverageClaimSummary> {
  const body = await fetchAuthorizedJson(
    `/api/v1/claims/coverages/${encodeURIComponent(coverageId)}/summary`,
  )
  return coverageClaimSummarySchema.parse(body)
}

export async function fetchReviewQueue(): Promise<ReviewQueueResponse> {
  const body = await fetchAuthorizedJson('/api/v1/review/queue')
  return reviewQueueResponseSchema.parse(body)
}

export async function startPriorAuthorizationReview(id: string): Promise<PriorAuthorization> {
  const body = await fetchAuthorizedJson(
    `/api/v1/prior-authorizations/${encodeURIComponent(id)}/review/start`,
    { method: 'POST' },
  )
  return priorAuthorizationSchema.parse(body)
}

export async function decidePriorAuthorization(
  id: string,
  input: PriorAuthorizationDecisionRequest,
): Promise<PriorAuthorization> {
  const body = await fetchAuthorizedJson(
    `/api/v1/prior-authorizations/${encodeURIComponent(id)}/decision`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(priorAuthorizationDecisionRequestSchema.parse(input)),
    },
  )
  return priorAuthorizationSchema.parse(body)
}

export async function startClaimReview(id: string): Promise<Claim> {
  const body = await fetchAuthorizedJson(
    `/api/v1/claims/${encodeURIComponent(id)}/review/start`,
    { method: 'POST' },
  )
  return claimSchema.parse(body)
}

export async function adjudicateClaim(id: string): Promise<ClaimAdjudicationResult> {
  const body = await fetchAuthorizedJson(
    `/api/v1/claims/${encodeURIComponent(id)}/adjudicate`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(claimAdjudicationRequestSchema.parse({})),
    },
  )
  return claimAdjudicationResultSchema.parse(body)
}

export async function adjudicateReviewQueue(limit?: number): Promise<Claim[]> {
  const body = await fetchAuthorizedJson('/api/v1/review/adjudicate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(adjudicateQueueRequestSchema.parse(limit ? { limit } : {})),
  })
  return claimsResponseSchema.parse(body).claims
}

export async function decideClaim(
  id: string,
  input: ClaimDecisionRequest,
): Promise<Claim> {
  const body = await fetchAuthorizedJson(
    `/api/v1/claims/${encodeURIComponent(id)}/decision`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(claimDecisionRequestSchema.parse(input)),
    },
  )
  return claimSchema.parse(body)
}
