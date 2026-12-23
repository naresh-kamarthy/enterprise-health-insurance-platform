import {
  createProviderRequestSchema,
  providerSchema,
  providersResponseSchema,
  updateProviderRequestSchema,
  type CreateProviderRequest,
  type Provider,
  type ProviderStatus,
  type UpdateProviderRequest,
} from '@ehim/contracts'
import { fetchAuthorizedJson } from '@/shared/lib/http'

export async function fetchProviders(
  status: ProviderStatus | 'ALL' = 'ACTIVE',
  query?: string,
): Promise<Provider[]> {
  const params = new URLSearchParams({ status })
  if (query && query.trim()) params.set('q', query.trim())
  const body = await fetchAuthorizedJson(`/api/v1/providers?${params.toString()}`)
  return providersResponseSchema.parse(body).providers
}

export async function fetchMyProviderOrganization(): Promise<Provider | null> {
  try {
    const body = await fetchAuthorizedJson('/api/v1/providers/me')
    return providerSchema.parse(body)
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('not found')) {
      return null
    }
    throw error
  }
}

export async function createProviderOrganization(input: CreateProviderRequest): Promise<Provider> {
  const parsed = createProviderRequestSchema.parse(input)
  const body = await fetchAuthorizedJson('/api/v1/providers', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(parsed),
  })
  return providerSchema.parse(body)
}

export async function updateProviderOrganization(
  providerId: string,
  input: UpdateProviderRequest,
): Promise<Provider> {
  const parsed = updateProviderRequestSchema.parse(input)
  const body = await fetchAuthorizedJson(`/api/v1/providers/${encodeURIComponent(providerId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(parsed),
  })
  return providerSchema.parse(body)
}
