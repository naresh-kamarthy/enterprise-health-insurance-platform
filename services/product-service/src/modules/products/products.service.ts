import type { HealthPlanProduct, Principal, ProductStatus } from '@ehim/contracts'
import { productsRepository } from './products.container.ts'
import { bumpCatalogVersion, cacheGet, cacheSet } from '../../platform/redis.ts'
import type {
  CreateProductInput,
  HealthPlanProductRecord,
  ProductListFilter,
  UpdateProductInput,
} from './products.types.ts'

const CATALOGUE_MANAGER_ROLES = ['UNDERWRITER', 'PLATFORM_ADMIN'] as const
const ALL_STATUSES: ProductStatus[] = ['DRAFT', 'ACTIVE', 'RETIRED']

function toProductResponse(product: HealthPlanProductRecord): HealthPlanProduct {
  return {
    id: product.id,
    code: product.code,
    name: product.name,
    description: product.description,
    coverageType: product.coverageType,
    sumInsured: product.sumInsured,
    deductible: product.deductible,
    status: product.status,
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
  }
}

function canManageCatalogue(principal: Principal) {
  return principal.roles.some((role) =>
    (CATALOGUE_MANAGER_ROLES as readonly string[]).includes(role),
  )
}

export async function listProducts(
  principal: Principal,
  options: { status?: ProductStatus | 'ALL' | undefined; limit?: number | undefined },
) {
  const privileged = canManageCatalogue(principal)
  const requested = options.status ?? (privileged ? 'ALL' : 'ACTIVE')
  const statuses =
    requested === 'ALL' ? (privileged ? ALL_STATUSES : ['ACTIVE' as const]) : [requested]

  const filter: ProductListFilter = {
    statuses: privileged || requested !== 'ACTIVE' ? statuses : ['ACTIVE'],
    limit: options.limit ?? 50,
  }

  const products = await productsRepository.listProducts(filter)
  return products.map(toProductResponse)
}

export async function getProduct(principal: Principal, productId: string) {
  const privileged = canManageCatalogue(principal)
  const scope = privileged ? 'mgr' : 'pub'
  const cached = await cacheGet<HealthPlanProduct>('product', [productId, scope])
  if (cached) return cached

  const product = await productsRepository.findProductById(productId)
  if (!product) return undefined
  if (product.status !== 'ACTIVE' && !privileged) return undefined

  const response = toProductResponse(product)
  await cacheSet('product', [productId, scope], response)
  return response
}

type CreateProductResult =
  | { ok: true; product: HealthPlanProduct }
  | { ok: false; reason: 'CODE_TAKEN' }

export async function createProduct(
  input: Omit<CreateProductInput, 'deductible' | 'status'> & {
    deductible?: number | undefined
    status?: ProductStatus | undefined
  },
): Promise<CreateProductResult> {
  const existing = await productsRepository.findProductByCode(input.code)
  if (existing) return { ok: false, reason: 'CODE_TAKEN' }

  const product = await productsRepository.createProduct({
    code: input.code,
    name: input.name,
    description: input.description,
    coverageType: input.coverageType,
    sumInsured: input.sumInsured,
    deductible: input.deductible ?? 0,
    status: input.status ?? 'DRAFT',
  })
  await bumpCatalogVersion()
  return { ok: true, product: toProductResponse(product) }
}

export async function updateProduct(productId: string, patch: UpdateProductInput) {
  if (patch.code) {
    const existing = await productsRepository.findProductByCode(patch.code)
    if (existing && existing.id !== productId) {
      return { ok: false as const, reason: 'CODE_TAKEN' as const }
    }
  }

  const product = await productsRepository.updateProduct(productId, patch)
  if (!product) return { ok: false as const, reason: 'NOT_FOUND' as const }
  await bumpCatalogVersion()
  return { ok: true as const, product: toProductResponse(product) }
}
