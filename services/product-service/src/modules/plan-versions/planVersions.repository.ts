import type {
  CreatePlanVersionInput,
  PlanVersionListFilter,
  PlanVersionRecord,
  UpdatePlanVersionInput,
} from './planVersions.types.ts'

export interface PlanVersionsRepository {
  findVersionById(id: string): Promise<PlanVersionRecord | undefined>
  listVersions(
    productId: string,
    filter: PlanVersionListFilter,
  ): Promise<PlanVersionRecord[]>
  nextVersionNumber(productId: string): Promise<number>
  createVersion(input: CreatePlanVersionInput): Promise<PlanVersionRecord>
  updateVersion(
    id: string,
    patch: UpdatePlanVersionInput,
  ): Promise<PlanVersionRecord | undefined>
  setVersionStatus(id: string, status: PlanVersionRecord['status']): Promise<void>
  retireActiveVersionsForProduct(productId: string, exceptId: string): Promise<void>
  deleteVersion(id: string): Promise<boolean>
}
