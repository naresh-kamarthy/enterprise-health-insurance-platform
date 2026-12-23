import {
  underwritingCaseSchema,
  underwritingCasesResponseSchema,
  underwritingDecisionRequestSchema,
  type UnderwritingCase,
  type UnderwritingCaseStatus,
  type UnderwritingDecisionRequest,
} from '@ehim/contracts'
import { fetchAuthorizedJson } from '@/shared/lib/http'

function toQuery(params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value))
  }
  const qs = search.toString()
  return qs ? `?${qs}` : ''
}

export async function listUnderwritingCases(options?: {
  status?: UnderwritingCaseStatus | undefined
  assignedToMe?: boolean | undefined
  limit?: number | undefined
}): Promise<UnderwritingCase[]> {
  const body = await fetchAuthorizedJson(
    `/api/v1/underwriting/cases${toQuery({
      status: options?.status,
      assignedToMe: options?.assignedToMe ? 'true' : undefined,
      limit: options?.limit,
    })}`,
  )
  return underwritingCasesResponseSchema.parse(body).cases
}

export async function startUnderwritingReview(caseId: string): Promise<UnderwritingCase> {
  const body = await fetchAuthorizedJson(
    `/api/v1/underwriting/cases/${encodeURIComponent(caseId)}/start`,
    { method: 'POST' },
  )
  return underwritingCaseSchema.parse(body)
}

export async function decideUnderwritingCase(
  caseId: string,
  input: UnderwritingDecisionRequest,
): Promise<UnderwritingCase> {
  const body = await fetchAuthorizedJson(
    `/api/v1/underwriting/cases/${encodeURIComponent(caseId)}/decision`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(underwritingDecisionRequestSchema.parse(input)),
    },
  )
  return underwritingCaseSchema.parse(body)
}
