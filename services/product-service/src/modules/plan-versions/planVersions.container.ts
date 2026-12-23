import { env } from '../../config/env.ts'
import { connectMongo } from '../../infrastructure/mongo.ts'
import { MongoPlanVersionsRepository } from './planVersions.mongoRepository.ts'
import type { PlanVersionsRepository } from './planVersions.repository.ts'
import type {
  CreatePlanVersionInput,
  PlanVersionListFilter,
  PlanVersionRecord,
  UpdatePlanVersionInput,
} from './planVersions.types.ts'

class UninitializedPlanVersionsRepository implements PlanVersionsRepository {
  private fail(): never {
    throw new Error('Plan versions repository has not been initialized')
  }

  findVersionById(_id: string): Promise<PlanVersionRecord | undefined> {
    return this.fail()
  }

  listVersions(
    _productId: string,
    _filter: PlanVersionListFilter,
  ): Promise<PlanVersionRecord[]> {
    return this.fail()
  }

  nextVersionNumber(_productId: string): Promise<number> {
    return this.fail()
  }

  createVersion(_input: CreatePlanVersionInput): Promise<PlanVersionRecord> {
    return this.fail()
  }

  updateVersion(
    _id: string,
    _patch: UpdatePlanVersionInput,
  ): Promise<PlanVersionRecord | undefined> {
    return this.fail()
  }

  setVersionStatus(_id: string, _status: PlanVersionRecord['status']): Promise<void> {
    return this.fail()
  }

  retireActiveVersionsForProduct(_productId: string, _exceptId: string): Promise<void> {
    return this.fail()
  }

  deleteVersion(_id: string): Promise<boolean> {
    return this.fail()
  }
}

class DelegatingPlanVersionsRepository implements PlanVersionsRepository {
  private delegate: PlanVersionsRepository = new UninitializedPlanVersionsRepository()

  setDelegate(repository: PlanVersionsRepository) {
    this.delegate = repository
  }

  findVersionById(id: string) {
    return this.delegate.findVersionById(id)
  }

  listVersions(productId: string, filter: PlanVersionListFilter) {
    return this.delegate.listVersions(productId, filter)
  }

  nextVersionNumber(productId: string) {
    return this.delegate.nextVersionNumber(productId)
  }

  createVersion(input: CreatePlanVersionInput) {
    return this.delegate.createVersion(input)
  }

  updateVersion(id: string, patch: UpdatePlanVersionInput) {
    return this.delegate.updateVersion(id, patch)
  }

  setVersionStatus(id: string, status: PlanVersionRecord['status']) {
    return this.delegate.setVersionStatus(id, status)
  }

  retireActiveVersionsForProduct(productId: string, exceptId: string) {
    return this.delegate.retireActiveVersionsForProduct(productId, exceptId)
  }

  deleteVersion(id: string) {
    return this.delegate.deleteVersion(id)
  }
}

export const planVersionsRepository = new DelegatingPlanVersionsRepository()

export async function initPlanVersionsRepository() {
  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI is required for the plan versions repository')
  }

  await connectMongo()
  planVersionsRepository.setDelegate(new MongoPlanVersionsRepository())
}
