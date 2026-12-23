import type {
  ProductCoverageType,
  ProductStatus,
} from '@ehim/contracts'

export type HealthPlanProductRecord = {
  id: string
  code: string
  name: string
  description: string | null
  coverageType: ProductCoverageType
  sumInsured: number
  deductible: number
  status: ProductStatus
  createdAt: Date
  updatedAt: Date
}

export type CreateProductInput = {
  code: string
  name: string
  description: string | null
  coverageType: ProductCoverageType
  sumInsured: number
  deductible: number
  status: ProductStatus
}

export type UpdateProductInput = {
  code?: string | undefined
  name?: string | undefined
  description?: string | null | undefined
  coverageType?: ProductCoverageType | undefined
  sumInsured?: number | undefined
  deductible?: number | undefined
  status?: ProductStatus | undefined
}

export type ProductListFilter = {
  statuses?: ProductStatus[] | undefined
  limit: number
}
