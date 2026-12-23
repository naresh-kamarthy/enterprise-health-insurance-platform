import { randomUUID } from 'node:crypto'
import type { ProductsRepository } from './products.repository.ts'
import type {
  CreateProductInput,
  HealthPlanProductRecord,
  ProductListFilter,
  UpdateProductInput,
} from './products.types.ts'
import { ProductModel } from './infrastructure/mongoModels.ts'

type ProductDocument = {
  _id: string
  code: string
  name: string
  description: string | null
  coverageType: HealthPlanProductRecord['coverageType']
  sumInsured: number
  deductible: number
  status: HealthPlanProductRecord['status']
  createdAt: Date
  updatedAt: Date
}

function toProduct(document: ProductDocument): HealthPlanProductRecord {
  return {
    id: document._id,
    code: document.code,
    name: document.name,
    description: document.description,
    coverageType: document.coverageType,
    sumInsured: document.sumInsured,
    deductible: document.deductible,
    status: document.status,
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
  }
}

export class MongoProductsRepository implements ProductsRepository {
  async findProductById(id: string) {
    const document: ProductDocument | null = await ProductModel.findById(id).lean()
    return document ? toProduct(document) : undefined
  }

  async findProductByCode(code: string) {
    const document: ProductDocument | null = await ProductModel.findOne({ code }).lean()
    return document ? toProduct(document) : undefined
  }

  async createProduct(input: CreateProductInput) {
    const now = new Date()
    const document = {
      _id: `prd_${randomUUID()}`,
      code: input.code,
      name: input.name,
      description: input.description,
      coverageType: input.coverageType,
      sumInsured: input.sumInsured,
      deductible: input.deductible,
      status: input.status,
      createdAt: now,
      updatedAt: now,
    }

    await ProductModel.create(document)
    return toProduct(document)
  }

  async updateProduct(id: string, patch: UpdateProductInput) {
    const document = await ProductModel.findByIdAndUpdate(
      id,
      { $set: { ...patch, updatedAt: new Date() } },
      { new: true },
    ).lean()

    return document ? toProduct(document as ProductDocument) : undefined
  }

  async listProducts(filter: ProductListFilter) {
    const query: Record<string, unknown> = {}
    if (filter.statuses && filter.statuses.length > 0) {
      query.status = filter.statuses.length === 1 ? filter.statuses[0] : { $in: filter.statuses }
    }

    const documents = await ProductModel.find(query)
      .sort({ name: 1 })
      .limit(filter.limit)
      .lean()

    return documents.map((document: any) => toProduct(document))
  }
}
