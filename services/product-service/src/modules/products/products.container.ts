import { env } from '../../config/env.ts'
import { connectMongo } from '../../infrastructure/mongo.ts'
import { MongoProductsRepository } from './products.mongoRepository.ts'
import type { ProductsRepository } from './products.repository.ts'
import type {
  CreateProductInput,
  HealthPlanProductRecord,
  ProductListFilter,
  UpdateProductInput,
} from './products.types.ts'

class UninitializedProductsRepository implements ProductsRepository {
  private fail(): never {
    throw new Error('Products repository has not been initialized')
  }

  findProductById(_id: string): Promise<HealthPlanProductRecord | undefined> {
    return this.fail()
  }

  findProductByCode(_code: string): Promise<HealthPlanProductRecord | undefined> {
    return this.fail()
  }

  createProduct(_input: CreateProductInput): Promise<HealthPlanProductRecord> {
    return this.fail()
  }

  updateProduct(
    _id: string,
    _patch: UpdateProductInput,
  ): Promise<HealthPlanProductRecord | undefined> {
    return this.fail()
  }

  listProducts(_filter: ProductListFilter): Promise<HealthPlanProductRecord[]> {
    return this.fail()
  }
}

class DelegatingProductsRepository implements ProductsRepository {
  private delegate: ProductsRepository = new UninitializedProductsRepository()

  setDelegate(repository: ProductsRepository) {
    this.delegate = repository
  }

  findProductById(id: string) {
    return this.delegate.findProductById(id)
  }

  findProductByCode(code: string) {
    return this.delegate.findProductByCode(code)
  }

  createProduct(input: CreateProductInput) {
    return this.delegate.createProduct(input)
  }

  updateProduct(id: string, patch: UpdateProductInput) {
    return this.delegate.updateProduct(id, patch)
  }

  listProducts(filter: ProductListFilter) {
    return this.delegate.listProducts(filter)
  }
}

export const productsRepository = new DelegatingProductsRepository()

export async function initProductsRepository() {
  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI is required for the products repository')
  }

  await connectMongo()
  productsRepository.setDelegate(new MongoProductsRepository())
}
