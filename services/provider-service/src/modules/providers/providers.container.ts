import { env } from '../../config/env.ts'
import { fieldCipher } from '../../platform/fieldCipher.ts'
import { connectMongo } from '../../infrastructure/mongo.ts'
import { MongoProvidersRepository } from './providers.mongoRepository.ts'
import type { ProvidersRepository } from './providers.repository.ts'
import type {
  CreateProviderInput,
  ProviderListFilter,
  ProviderOrganization,
  UpdateProviderInput,
} from './providers.types.ts'

class UninitializedProvidersRepository implements ProvidersRepository {
  private fail(): never {
    throw new Error('Providers repository has not been initialized')
  }

  findProviderById(_id: string): Promise<ProviderOrganization | undefined> {
    return this.fail()
  }

  findProviderByOwnerUserId(_userId: string): Promise<ProviderOrganization | undefined> {
    return this.fail()
  }

  createProvider(_input: CreateProviderInput): Promise<ProviderOrganization> {
    return this.fail()
  }

  updateProvider(
    _id: string,
    _patch: UpdateProviderInput,
  ): Promise<ProviderOrganization | undefined> {
    return this.fail()
  }

  listProviders(_filter: ProviderListFilter): Promise<ProviderOrganization[]> {
    return this.fail()
  }
}

class DelegatingProvidersRepository implements ProvidersRepository {
  private delegate: ProvidersRepository = new UninitializedProvidersRepository()

  setDelegate(repository: ProvidersRepository) {
    this.delegate = repository
  }

  findProviderById(id: string) {
    return this.delegate.findProviderById(id)
  }

  findProviderByOwnerUserId(userId: string) {
    return this.delegate.findProviderByOwnerUserId(userId)
  }

  createProvider(input: CreateProviderInput) {
    return this.delegate.createProvider(input)
  }

  updateProvider(id: string, patch: UpdateProviderInput) {
    return this.delegate.updateProvider(id, patch)
  }

  listProviders(filter: ProviderListFilter) {
    return this.delegate.listProviders(filter)
  }
}

export const providersRepository = new DelegatingProvidersRepository()

export async function initProvidersRepository() {
  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI is required for the providers repository')
  }

  await connectMongo()
  providersRepository.setDelegate(new MongoProvidersRepository(fieldCipher))
}
