import {
  addInvestigationFindingRequestSchema,
  closeInvestigationRequestSchema,
  createInvestigationRequestSchema,
  investigationSchema,
  investigationsResponseSchema,
  setInvestigationRecommendationRequestSchema,
  type AddInvestigationFindingRequest,
  type CloseInvestigationRequest,
  type CreateInvestigationRequest,
  type Investigation,
  type InvestigationStatus,
  type InvestigationSubjectType,
  type SetInvestigationRecommendationRequest,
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

export async function listInvestigations(options?: {
  subjectType?: InvestigationSubjectType | undefined
  subjectId?: string | undefined
  status?: InvestigationStatus | undefined
  assignedToMe?: boolean | undefined
  limit?: number | undefined
}): Promise<Investigation[]> {
  const body = await fetchAuthorizedJson(
    `/api/v1/investigations${toQuery({
      subjectType: options?.subjectType,
      subjectId: options?.subjectId,
      status: options?.status,
      assignedToMe: options?.assignedToMe ? 'true' : undefined,
      limit: options?.limit,
    })}`,
  )
  return investigationsResponseSchema.parse(body).investigations
}

export async function createInvestigation(
  input: CreateInvestigationRequest,
): Promise<Investigation> {
  const body = await fetchAuthorizedJson('/api/v1/investigations', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': crypto.randomUUID(),
    },
    body: JSON.stringify(createInvestigationRequestSchema.parse(input)),
  })
  return investigationSchema.parse(body)
}

export async function startInvestigation(investigationId: string): Promise<Investigation> {
  const body = await fetchAuthorizedJson(
    `/api/v1/investigations/${encodeURIComponent(investigationId)}/start`,
    { method: 'POST' },
  )
  return investigationSchema.parse(body)
}

export async function addInvestigationFinding(
  investigationId: string,
  input: AddInvestigationFindingRequest,
): Promise<Investigation> {
  const body = await fetchAuthorizedJson(
    `/api/v1/investigations/${encodeURIComponent(investigationId)}/findings`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(addInvestigationFindingRequestSchema.parse(input)),
    },
  )
  return investigationSchema.parse(body)
}

export async function setInvestigationRecommendation(
  investigationId: string,
  input: SetInvestigationRecommendationRequest,
): Promise<Investigation> {
  const body = await fetchAuthorizedJson(
    `/api/v1/investigations/${encodeURIComponent(investigationId)}/recommendation`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(setInvestigationRecommendationRequestSchema.parse(input)),
    },
  )
  return investigationSchema.parse(body)
}

export async function closeInvestigation(
  investigationId: string,
  input: CloseInvestigationRequest,
): Promise<Investigation> {
  const body = await fetchAuthorizedJson(
    `/api/v1/investigations/${encodeURIComponent(investigationId)}/close`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(closeInvestigationRequestSchema.parse(input)),
    },
  )
  return investigationSchema.parse(body)
}
