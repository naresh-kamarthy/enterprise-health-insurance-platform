import { randomUUID } from 'node:crypto'
import type { PlanVersionsRepository } from './planVersions.repository.ts'
import type {
  CreatePlanVersionInput,
  PlanVersionListFilter,
  PlanVersionRecord,
  UpdatePlanVersionInput,
} from './planVersions.types.ts'
import { PlanVersionModel } from './infrastructure/mongoModels.ts'

type PlanVersionDocument = {
  _id: string
  productId: string
  version: number
  status: PlanVersionRecord['status']
  effectiveFrom: string
  effectiveTo: string | null
  benefitRules: PlanVersionRecord['benefitRules']
  eligibilityRules: PlanVersionRecord['eligibilityRules']
  premiumRules: PlanVersionRecord['premiumRules']
  createdAt: Date
  updatedAt: Date
}

function toPlanVersion(document: PlanVersionDocument): PlanVersionRecord {
  return {
    id: document._id,
    productId: document.productId,
    version: document.version,
    status: document.status,
    effectiveFrom: document.effectiveFrom,
    effectiveTo: document.effectiveTo,
    benefitRules: document.benefitRules,
    eligibilityRules: document.eligibilityRules,
    premiumRules: document.premiumRules,
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
  }
}

export class MongoPlanVersionsRepository implements PlanVersionsRepository {
  async findVersionById(id: string) {
    const document: PlanVersionDocument | null = await PlanVersionModel.findById(id).lean()
    return document ? toPlanVersion(document) : undefined
  }

  async listVersions(productId: string, filter: PlanVersionListFilter) {
    const query: Record<string, unknown> = { productId }
    if (filter.statuses && filter.statuses.length > 0) {
      query.status = filter.statuses.length === 1 ? filter.statuses[0] : { $in: filter.statuses }
    }

    const documents = await PlanVersionModel.find(query).sort({ version: -1 }).lean()
    return documents.map((document: any) => toPlanVersion(document))
  }

  async nextVersionNumber(productId: string) {
    const latest = await PlanVersionModel.findOne({ productId })
      .sort({ version: -1 })
      .select({ version: 1 })
      .lean()
    return (latest?.version ?? 0) + 1
  }

  async createVersion(input: CreatePlanVersionInput) {
    const now = new Date()
    const document = {
      _id: `plv_${randomUUID()}`,
      productId: input.productId,
      version: await this.nextVersionNumber(input.productId),
      status: 'DRAFT' as const,
      effectiveFrom: input.effectiveFrom,
      effectiveTo: input.effectiveTo,
      benefitRules: input.benefitRules,
      eligibilityRules: input.eligibilityRules,
      premiumRules: input.premiumRules,
      createdAt: now,
      updatedAt: now,
    }

    await PlanVersionModel.create(document)
    return toPlanVersion(document)
  }

  async updateVersion(id: string, patch: UpdatePlanVersionInput) {
    const document = await PlanVersionModel.findByIdAndUpdate(
      id,
      { $set: { ...patch, updatedAt: new Date() } },
      { new: true },
    ).lean()

    return document ? toPlanVersion(document as PlanVersionDocument) : undefined
  }

  async setVersionStatus(id: string, status: PlanVersionRecord['status']) {
    await PlanVersionModel.updateOne({ _id: id }, { status, updatedAt: new Date() })
  }

  async retireActiveVersionsForProduct(productId: string, exceptId: string) {
    await PlanVersionModel.updateMany(
      { productId, status: 'ACTIVE', _id: { $ne: exceptId } },
      { status: 'RETIRED', updatedAt: new Date() },
    )
  }

  async deleteVersion(id: string) {
    const result = await PlanVersionModel.deleteOne({ _id: id, status: 'DRAFT' })
    return result.deletedCount > 0
  }
}
