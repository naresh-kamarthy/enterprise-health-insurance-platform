import {
  createPlanVersionRequestSchema,
  createProductRequestSchema,
  healthPlanProductSchema,
  planVersionSchema,
  planVersionsResponseSchema,
  planVersionStatusRequestSchema,
  productsResponseSchema,
  type CreatePlanVersionRequest,
  type CreateProductRequest,
  type HealthPlanProduct,
  type PlanVersion,
} from '@ehim/contracts'
import { fetchAuthorizedJson } from '@/shared/lib/http'

export async function fetchProducts(status: 'DRAFT' | 'ACTIVE' | 'RETIRED' | 'ALL' = 'ACTIVE'): Promise<HealthPlanProduct[]> {
  const body = await fetchAuthorizedJson(`/api/v1/products?status=${status}`)
  return productsResponseSchema.parse(body).products
}

export async function createProduct(input: CreateProductRequest): Promise<HealthPlanProduct> {
  const parsed = createProductRequestSchema.parse(input)
  const body = await fetchAuthorizedJson('/api/v1/products', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(parsed),
  })
  return healthPlanProductSchema.parse(body)
}

export async function fetchPlanVersions(
  productId: string,
  status: 'DRAFT' | 'ACTIVE' | 'RETIRED' | 'ALL' = 'ACTIVE',
): Promise<PlanVersion[]> {
  const body = await fetchAuthorizedJson(
    `/api/v1/products/${encodeURIComponent(productId)}/versions?status=${status}`,
  )
  return planVersionsResponseSchema.parse(body).versions
}

export async function createPlanVersion(
  productId: string,
  input: CreatePlanVersionRequest,
): Promise<PlanVersion> {
  const parsed = createPlanVersionRequestSchema.parse(input)
  const body = await fetchAuthorizedJson(
    `/api/v1/products/${encodeURIComponent(productId)}/versions`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(parsed),
    },
  )
  return planVersionSchema.parse(body)
}

export async function transitionPlanVersionStatus(
  productId: string,
  versionId: string,
  status: 'ACTIVE' | 'RETIRED',
): Promise<PlanVersion> {
  const parsed = planVersionStatusRequestSchema.parse({ status })
  const body = await fetchAuthorizedJson(
    `/api/v1/products/${encodeURIComponent(productId)}/versions/${encodeURIComponent(versionId)}/status`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(parsed),
    },
  )
  return planVersionSchema.parse(body)
}

export async function deletePlanVersion(productId: string, versionId: string): Promise<void> {
  await fetchAuthorizedJson(
    `/api/v1/products/${encodeURIComponent(productId)}/versions/${encodeURIComponent(versionId)}`,
    { method: 'DELETE' },
  )
}
