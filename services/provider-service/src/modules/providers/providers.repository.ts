import type {
  CreateProviderInput,
  ProviderListFilter,
  ProviderOrganization,
  UpdateProviderInput,
} from './providers.types.ts'

export interface ProvidersRepository {
  findProviderById(id: string): Promise<ProviderOrganization | undefined>
  findProviderByOwnerUserId(userId: string): Promise<ProviderOrganization | undefined>
  createProvider(input: CreateProviderInput): Promise<ProviderOrganization>
  updateProvider(
    id: string,
    patch: UpdateProviderInput,
  ): Promise<ProviderOrganization | undefined>
  listProviders(filter: ProviderListFilter): Promise<ProviderOrganization[]>
}
