import type {
  MemberAddress,
  ProviderStatus,
  ProviderType,
} from '@ehim/contracts'

export type { MemberAddress }

export type ProviderOrganization = {
  id: string
  ownerUserId: string
  name: string
  type: ProviderType
  status: ProviderStatus
  contactEmail: string | null
  contactPhone: string | null
  address: MemberAddress | null
  createdAt: Date
  updatedAt: Date
}

export type CreateProviderInput = {
  ownerUserId: string
  name: string
  type: ProviderType
  contactEmail: string | null
  contactPhone: string | null
  address: MemberAddress | null
  status: ProviderStatus
}

export type UpdateProviderInput = {
  name?: string | undefined
  type?: ProviderType | undefined
  contactEmail?: string | null | undefined
  contactPhone?: string | null | undefined
  address?: MemberAddress | null | undefined
  status?: ProviderStatus | undefined
}

export type ProviderListFilter = {
  statuses?: ProviderStatus[] | undefined
  query?: string | undefined
  limit: number
}
