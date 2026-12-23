import type { Principal, ProviderStatus } from '@ehim/contracts'
import { providersRepository } from './providers.container.ts'
import type {
  CreateProviderInput,
  ProviderListFilter,
  ProviderOrganization,
  UpdateProviderInput,
} from './providers.types.ts'

const DIRECTORY_ROLES = ['PROVIDER_STAFF', 'PLATFORM_ADMIN'] as const
const ALL_STATUSES: ProviderStatus[] = ['PENDING', 'ACTIVE', 'SUSPENDED']

type ProviderResponse = {
  id: string
  name: string
  type: ProviderOrganization['type']
  status: ProviderOrganization['status']
  contactEmail: string | null
  contactPhone: string | null
  address: ProviderOrganization['address']
  createdAt: string
  updatedAt: string
}

function toProviderResponse(provider: ProviderOrganization): ProviderResponse {
  return {
    id: provider.id,
    name: provider.name,
    type: provider.type,
    status: provider.status,
    contactEmail: provider.contactEmail,
    contactPhone: provider.contactPhone,
    address: provider.address,
    createdAt: provider.createdAt.toISOString(),
    updatedAt: provider.updatedAt.toISOString(),
  }
}

function canSeeAllStatuses(principal: Principal) {
  return principal.roles.some((role) =>
    (DIRECTORY_ROLES as readonly string[]).includes(role),
  )
}

export async function listProviders(
  principal: Principal,
  options: { query?: string | undefined; status?: ProviderStatus | 'ALL' | undefined; limit?: number | undefined },
) {
  const privileged = canSeeAllStatuses(principal)
  const requested = options.status ?? 'ACTIVE'
  const statuses =
    requested === 'ALL'
      ? privileged
        ? ALL_STATUSES
        : ['ACTIVE' as const]
      : [requested]

  const filter: ProviderListFilter = {
    statuses: privileged || requested !== 'ACTIVE' ? statuses : ['ACTIVE'],
    limit: options.limit ?? 50,
  }
  if (options.query) filter.query = options.query

  const providers = await providersRepository.listProviders(filter)
  return providers.map(toProviderResponse)
}

export async function getProvider(principal: Principal, providerId: string) {
  const provider = await providersRepository.findProviderById(providerId)
  if (!provider) return undefined
  if (provider.status !== 'ACTIVE' && !canSeeAllStatuses(principal)) return undefined
  return toProviderResponse(provider)
}

export async function getMyProviderOrganization(principal: Principal) {
  const provider = await providersRepository.findProviderByOwnerUserId(principal.subject)
  return provider ? toProviderResponse(provider) : undefined
}

type CreateProviderResult =
  | { ok: true; provider: ProviderResponse }
  | { ok: false; reason: 'ALREADY_EXISTS' }

export async function createProviderForPrincipal(
  principal: Principal,
  input: Omit<CreateProviderInput, 'ownerUserId' | 'status'>,
): Promise<CreateProviderResult> {
  const existing = await providersRepository.findProviderByOwnerUserId(principal.subject)
  if (existing) return { ok: false, reason: 'ALREADY_EXISTS' }

  const provider = await providersRepository.createProvider({
    ...input,
    ownerUserId: principal.subject,
    status: 'PENDING',
  })
  return { ok: true, provider: toProviderResponse(provider) }
}

export async function updateProviderForPrincipal(
  principal: Principal,
  providerId: string,
  patch: UpdateProviderInput,
) {
  const provider = await providersRepository.findProviderById(providerId)
  if (!provider) return { ok: false as const, reason: 'NOT_FOUND' as const }

  const isAdmin = principal.roles.includes('PLATFORM_ADMIN')
  const isOwner = provider.ownerUserId === principal.subject

  if (!isAdmin && !isOwner) {
    return { ok: false as const, reason: 'NOT_FOUND' as const }
  }

  if (!isAdmin && patch.status !== undefined) {
    return { ok: false as const, reason: 'FORBIDDEN_STATUS_CHANGE' as const }
  }

  const allowedPatch: UpdateProviderInput = isAdmin
    ? patch
    : {
        name: patch.name,
        type: patch.type,
        contactEmail: patch.contactEmail,
        contactPhone: patch.contactPhone,
        address: patch.address,
      }

  const updated = await providersRepository.updateProvider(providerId, allowedPatch)
  if (!updated) return { ok: false as const, reason: 'NOT_FOUND' as const }
  return { ok: true as const, provider: toProviderResponse(updated) }
}
