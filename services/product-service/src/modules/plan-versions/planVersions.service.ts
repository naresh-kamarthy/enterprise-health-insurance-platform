import type {
  PlanVersion,
  PlanVersionStatus,
  Principal,
} from '@ehim/contracts'
import { planVersionsRepository } from './planVersions.container.ts'
import { productsRepository } from '../products/products.container.ts'
import { bumpCatalogVersion, cacheGet, cacheSet } from '../../platform/redis.ts'
import type {
  CreatePlanVersionInput,
  PlanVersionListFilter,
  PlanVersionRecord,
  UpdatePlanVersionInput,
} from './planVersions.types.ts'

const CATALOGUE_MANAGER_ROLES = ['UNDERWRITER', 'PLATFORM_ADMIN'] as const
const ALL_STATUSES: PlanVersionStatus[] = ['DRAFT', 'ACTIVE', 'RETIRED']

function toPlanVersionResponse(version: PlanVersionRecord): PlanVersion {
  return {
    id: version.id,
    productId: version.productId,
    version: version.version,
    status: version.status,
    effectiveFrom: version.effectiveFrom,
    effectiveTo: version.effectiveTo,
    benefitRules: version.benefitRules,
    eligibilityRules: version.eligibilityRules,
    premiumRules: version.premiumRules,
    createdAt: version.createdAt.toISOString(),
    updatedAt: version.updatedAt.toISOString(),
  }
}

function canManageCatalogue(principal: Principal) {
  return principal.roles.some((role) =>
    (CATALOGUE_MANAGER_ROLES as readonly string[]).includes(role),
  )
}

function visibleStatuses(principal: Principal, requested?: PlanVersionStatus | 'ALL') {
  if (canManageCatalogue(principal)) {
    return requested === 'ALL' || requested === undefined ? ALL_STATUSES : [requested]
  }
  return ['ACTIVE' as const]
}

export async function listPlanVersions(
  principal: Principal,
  productId: string,
  options: { status?: PlanVersionStatus | 'ALL' | undefined },
) {
  const product = await productsRepository.findProductById(productId)
  if (!product) return undefined
  if (product.status !== 'ACTIVE' && !canManageCatalogue(principal)) return undefined

  const filter: PlanVersionListFilter = {
    statuses: visibleStatuses(principal, options.status),
  }
  const scope = canManageCatalogue(principal) ? 'mgr' : 'pub'
  const statuses = filter.statuses ?? []
  const cacheKey = [productId, statuses.join(','), scope]
  const cached = await cacheGet<PlanVersion[]>('plan-versions', cacheKey)
  if (cached) return cached

  const versions = await planVersionsRepository.listVersions(productId, filter)
  const response = versions.map(toPlanVersionResponse)
  await cacheSet('plan-versions', cacheKey, response)
  return response
}

export async function getPlanVersion(principal: Principal, productId: string, versionId: string) {
  const privileged = canManageCatalogue(principal)
  const scope = privileged ? 'mgr' : 'pub'
  const cached = await cacheGet<PlanVersion>('plan-version', [productId, versionId, scope])
  if (cached) return cached

  const version = await planVersionsRepository.findVersionById(versionId)
  if (!version || version.productId !== productId) return undefined

  const product = await productsRepository.findProductById(productId)
  if (!product) return undefined

  if (!privileged) {
    if (version.status !== 'ACTIVE' || product.status !== 'ACTIVE') return undefined
  }

  const response = toPlanVersionResponse(version)
  await cacheSet('plan-version', [productId, versionId, scope], response)
  return response
}

type CreatePlanVersionResult =
  | { ok: true; version: PlanVersion }
  | { ok: false; reason: 'PRODUCT_NOT_FOUND' }

export async function createPlanVersion(
  principal: Principal,
  productId: string,
  input: Omit<CreatePlanVersionInput, 'productId'>,
): Promise<CreatePlanVersionResult> {
  if (!canManageCatalogue(principal)) {
    return { ok: false, reason: 'PRODUCT_NOT_FOUND' }
  }

  const product = await productsRepository.findProductById(productId)
  if (!product) return { ok: false, reason: 'PRODUCT_NOT_FOUND' }

  const version = await planVersionsRepository.createVersion({ ...input, productId })
  await bumpCatalogVersion()
  return { ok: true, version: toPlanVersionResponse(version) }
}

type UpdatePlanVersionResult =
  | { ok: true; version: PlanVersion }
  | { ok: false; reason: 'NOT_FOUND' | 'IMMUTABLE' }

export async function updatePlanVersion(
  principal: Principal,
  productId: string,
  versionId: string,
  patch: UpdatePlanVersionInput,
): Promise<UpdatePlanVersionResult> {
  if (!canManageCatalogue(principal)) return { ok: false, reason: 'NOT_FOUND' }

  const existing = await planVersionsRepository.findVersionById(versionId)
  if (!existing || existing.productId !== productId) return { ok: false, reason: 'NOT_FOUND' }
  if (existing.status !== 'DRAFT') return { ok: false, reason: 'IMMUTABLE' }

  const version = await planVersionsRepository.updateVersion(versionId, patch)
  if (!version) return { ok: false, reason: 'NOT_FOUND' }
  await bumpCatalogVersion()
  return { ok: true, version: toPlanVersionResponse(version) }
}

type VersionStatusResult =
  | { ok: true; version: PlanVersion }
  | { ok: false; reason: 'NOT_FOUND' | 'INVALID_TRANSITION' }

export async function transitionPlanVersionStatus(
  principal: Principal,
  productId: string,
  versionId: string,
  target: 'ACTIVE' | 'RETIRED',
): Promise<VersionStatusResult> {
  if (!canManageCatalogue(principal)) return { ok: false, reason: 'NOT_FOUND' }

  const existing = await planVersionsRepository.findVersionById(versionId)
  if (!existing || existing.productId !== productId) return { ok: false, reason: 'NOT_FOUND' }

  const allowed =
    (existing.status === 'DRAFT' && target === 'ACTIVE') ||
    (existing.status === 'ACTIVE' && target === 'RETIRED')
  if (!allowed) return { ok: false, reason: 'INVALID_TRANSITION' }

  if (target === 'ACTIVE') {
    await planVersionsRepository.retireActiveVersionsForProduct(productId, versionId)
  }
  await planVersionsRepository.setVersionStatus(versionId, target)

  const updated = await planVersionsRepository.findVersionById(versionId)
  if (!updated) return { ok: false, reason: 'NOT_FOUND' }
  await bumpCatalogVersion()
  return { ok: true, version: toPlanVersionResponse(updated) }
}

export async function deletePlanVersion(
  principal: Principal,
  productId: string,
  versionId: string,
): Promise<{ ok: true } | { ok: false; reason: 'NOT_FOUND' | 'IMMUTABLE' }> {
  if (!canManageCatalogue(principal)) return { ok: false, reason: 'NOT_FOUND' }

  const existing = await planVersionsRepository.findVersionById(versionId)
  if (!existing || existing.productId !== productId) return { ok: false, reason: 'NOT_FOUND' }
  if (existing.status !== 'DRAFT') return { ok: false, reason: 'IMMUTABLE' }

  const deleted = await planVersionsRepository.deleteVersion(versionId)
  if (!deleted) return { ok: false, reason: 'NOT_FOUND' }
  await bumpCatalogVersion()
  return { ok: true }
}
