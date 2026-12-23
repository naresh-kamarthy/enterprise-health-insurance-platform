import type {
  CreateProductInput,
  HealthPlanProductRecord,
  ProductListFilter,
  UpdateProductInput,
} from './products.types.ts'

export interface ProductsRepository {
  findProductById(id: string): Promise<HealthPlanProductRecord | undefined>
  findProductByCode(code: string): Promise<HealthPlanProductRecord | undefined>
  createProduct(input: CreateProductInput): Promise<HealthPlanProductRecord>
  updateProduct(
    id: string,
    patch: UpdateProductInput,
  ): Promise<HealthPlanProductRecord | undefined>
  listProducts(filter: ProductListFilter): Promise<HealthPlanProductRecord[]>
}
