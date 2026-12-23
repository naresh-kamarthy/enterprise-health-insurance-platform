import { Router, type Response } from 'express'
import {
  createProductRequestSchema,
  healthPlanProductSchema,
  productQuerySchema,
  productsResponseSchema,
  updateProductRequestSchema,
} from '@ehim/contracts'
import { requireAuth, requireRole } from '../../platform/auth.ts'
import type { AuthenticatedRequest } from '../../platform/auth.ts'
import {
  createProduct,
  getProduct,
  listProducts,
  updateProduct,
} from './products.service.ts'

export const productsRouter = Router()

const browseRoles = ['POLICYHOLDER', 'PROVIDER_STAFF', 'AGENT', 'UNDERWRITER', 'CLAIMS_ANALYST', 'PLATFORM_ADMIN'] as const
const manageRoles = ['UNDERWRITER', 'PLATFORM_ADMIN'] as const

function validationError(response: Response, message: string) {
  response.status(400).json({ error: { code: 'VALIDATION_ERROR', message } })
}

function authenticationRequired(response: Response) {
  response.status(401).json({ error: { code: 'AUTHENTICATION_REQUIRED', message: 'Authentication is required' } })
}

function notFound(response: Response, message: string) {
  response.status(404).json({ error: { code: 'NOT_FOUND', message } })
}

productsRouter.get('/', requireAuth, requireRole(...browseRoles), async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const parsed = productQuerySchema.safeParse(request.query)
  if (!parsed.success) {
    validationError(response, 'Invalid product query')
    return
  }

  const products = await listProducts(request.principal, {
    status: parsed.data.status,
    limit: parsed.data.limit,
  })

  response.status(200).json(productsResponseSchema.parse({ products }))
})

productsRouter.get('/:productId', requireAuth, requireRole(...browseRoles), async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const { productId } = request.params as { productId: string }
  const product = await getProduct(request.principal, productId)
  if (!product) {
    notFound(response, 'Product not found')
    return
  }

  response.status(200).json(healthPlanProductSchema.parse(product))
})

productsRouter.post('/', requireAuth, requireRole(...manageRoles), async (request: AuthenticatedRequest, response) => {
  const parsed = createProductRequestSchema.safeParse(request.body)
  if (!parsed.success) {
    validationError(response, 'Invalid product request')
    return
  }

  const result = await createProduct({
    code: parsed.data.code,
    name: parsed.data.name,
    description: parsed.data.description ?? null,
    coverageType: parsed.data.coverageType,
    sumInsured: parsed.data.sumInsured,
    deductible: parsed.data.deductible,
    status: parsed.data.status,
  })

  if (!result.ok) {
    response.status(409).json({
      error: { code: 'PRODUCT_CODE_TAKEN', message: 'A product with this code already exists' },
    })
    return
  }

  response.status(201).json(healthPlanProductSchema.parse(result.product))
})

productsRouter.patch(
  '/:productId',
  requireAuth,
  requireRole(...manageRoles),
  async (request: AuthenticatedRequest, response) => {
    const parsed = updateProductRequestSchema.safeParse(request.body)
    if (!parsed.success) {
      validationError(response, 'Invalid product update')
      return
    }

    const { productId } = request.params as { productId: string }
    const { description, ...rest } = parsed.data
    const result = await updateProduct(productId, {
      ...rest,
      ...(description === undefined ? {} : { description: description ?? null }),
    })

    if (!result.ok) {
      if (result.reason === 'CODE_TAKEN') {
        response.status(409).json({
          error: { code: 'PRODUCT_CODE_TAKEN', message: 'A product with this code already exists' },
        })
        return
      }
      notFound(response, 'Product not found')
      return
    }

    response.status(200).json(healthPlanProductSchema.parse(result.product))
  },
)
