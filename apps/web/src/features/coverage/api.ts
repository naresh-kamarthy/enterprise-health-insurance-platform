import {
  cancelCoverageRequestSchema,
  createEnrollmentRequestSchema,
  coverageEligibilityResponseSchema,
  coveragesResponseSchema,
  coverageSchema,
  markRenewalNoticeReadResponseSchema,
  reinstateCoverageRequestSchema,
  renewalNoticesResponseSchema,
  renewalPreviewResponseSchema,
  renewCoverageRequestSchema,
  type Coverage,
  type CoverageEligibilityResponse,
  type RenewalNotice,
  type RenewalPreviewResponse,
} from '@ehim/contracts'
import { fetchAuthorizedJson } from '@/shared/lib/http'
import { CONSENT_DOCUMENTS } from './consentDocuments'

const ENROLLMENT_CONSENTS = CONSENT_DOCUMENTS.map((doc) => ({
  kind: doc.kind,
  version: doc.version,
  accepted: true as const,
}))

export async function fetchMyCoverages(): Promise<Coverage[]> {
  const body = await fetchAuthorizedJson('/api/v1/coverage/me')
  return coveragesResponseSchema.parse(body).coverages
}

export async function fetchMyEligibility(productId?: string): Promise<CoverageEligibilityResponse> {
  const query = productId ? `?productId=${encodeURIComponent(productId)}` : ''
  const body = await fetchAuthorizedJson(`/api/v1/coverage/eligibility${query}`)
  return coverageEligibilityResponseSchema.parse(body)
}

export async function fetchMemberEligibility(
  memberId: string,
  productId?: string,
): Promise<CoverageEligibilityResponse> {
  const params = new URLSearchParams({ memberId })
  if (productId) params.set('productId', productId)
  const body = await fetchAuthorizedJson(`/api/v1/coverage/eligibility?${params.toString()}`)
  return coverageEligibilityResponseSchema.parse(body)
}

export async function fetchDueRenewals(withinDays = 60): Promise<Coverage[]> {
  const body = await fetchAuthorizedJson(
    `/api/v1/coverage/renewals/due?withinDays=${encodeURIComponent(String(withinDays))}`,
  )
  return coveragesResponseSchema.parse(body).coverages
}

export async function enrollFromQuote(quoteId: string): Promise<Coverage> {
  const body = await fetchAuthorizedJson('/api/v1/coverage/enrollments', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': crypto.randomUUID(),
    },
    body: JSON.stringify(
      createEnrollmentRequestSchema.parse({ quoteId, consents: ENROLLMENT_CONSENTS }),
    ),
  })
  return coverageSchema.parse(body)
}

export async function fetchRenewalPreview(coverageId: string): Promise<RenewalPreviewResponse> {
  const body = await fetchAuthorizedJson(
    `/api/v1/coverage/${encodeURIComponent(coverageId)}/renewal-preview`,
  )
  return renewalPreviewResponseSchema.parse(body)
}

export async function renewCoverage(coverageId: string): Promise<Coverage> {
  const body = await fetchAuthorizedJson(
    `/api/v1/coverage/${encodeURIComponent(coverageId)}/renew`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': crypto.randomUUID(),
      },
      body: JSON.stringify(renewCoverageRequestSchema.parse({ accepted: true })),
    },
  )
  return coverageSchema.parse(body)
}

export async function cancelCoverage(coverageId: string, reason?: string): Promise<Coverage> {
  const body = await fetchAuthorizedJson(
    `/api/v1/coverage/${encodeURIComponent(coverageId)}/cancel`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        cancelCoverageRequestSchema.parse(reason?.trim() ? { reason: reason.trim() } : {}),
      ),
    },
  )
  return coverageSchema.parse(body)
}

export async function reinstateCoverage(coverageId: string, reason?: string): Promise<Coverage> {
  const body = await fetchAuthorizedJson(
    `/api/v1/coverage/${encodeURIComponent(coverageId)}/reinstate`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        reinstateCoverageRequestSchema.parse(reason?.trim() ? { reason: reason.trim() } : {}),
      ),
    },
  )
  return coverageSchema.parse(body)
}

export async function fetchRenewalNotices(unreadOnly = false): Promise<RenewalNotice[]> {
  const query = unreadOnly ? '?unreadOnly=true' : ''
  const body = await fetchAuthorizedJson(`/api/v1/coverage/renewal-notices${query}`)
  return renewalNoticesResponseSchema.parse(body).notices
}

export async function markRenewalNoticeRead(noticeId: string): Promise<RenewalNotice> {
  const body = await fetchAuthorizedJson(
    `/api/v1/coverage/renewal-notices/${encodeURIComponent(noticeId)}/read`,
    { method: 'POST' },
  )
  return markRenewalNoticeReadResponseSchema.parse(body).notice
}
