import { Router, type Response } from 'express'
import {
  createPlanVersionRequestSchema,
  planVersionQuerySchema,
  planVersionSchema,
  planVersionsResponseSchema,
  planVersionStatusRequestSchema,
  updatePlanVersionRequestSchema,
} from '@ehim/contracts'
import { requireAuth, requireRole } from '../../platform/auth.ts'
import type { AuthenticatedRequest } from '../../platform/auth.ts'
import {
  createPlanVersion,
  deletePlanVersion,
  getPlanVersion,
  listPlanVersions,
  transitionPlanVersionStatus,
  updatePlanVersion,
} from './planVersions.service.ts'

export const planVersionsRouter = Router()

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

planVersionsRouter.get(
  '/:productId/versions',
  requireAuth,
  requireRole(...browseRoles),
  async (request: AuthenticatedRequest, response) => {
    if (!request.principal) {
      authenticationRequired(response)
      return
    }

    const parsed = planVersionQuerySchema.safeParse(request.query)
    if (!parsed.success) {
      validationError(response, 'Invalid plan version query')
      return
    }

    const { productId } = request.params as { productId: string }
    const versions = await listPlanVersions(request.principal, productId, {
      status: parsed.data.status,
    })
    if (!versions) {
      notFound(response, 'Product not found')
      return
    }

    response.status(200).json(planVersionsResponseSchema.parse({ versions }))
  },
)

planVersionsRouter.get(
  '/:productId/versions/:versionId',
  requireAuth,
  requireRole(...browseRoles),
  async (request: AuthenticatedRequest, response) => {
    if (!request.principal) {
      authenticationRequired(response)
      return
    }

    const { productId, versionId } = request.params as { productId: string; versionId: string }
    const version = await getPlanVersion(request.principal, productId, versionId)
    if (!version) {
      notFound(response, 'Plan version not found')
      return
    }

    response.status(200).json(planVersionSchema.parse(version))
  },
)

planVersionsRouter.post(
  '/:productId/versions',
  requireAuth,
  requireRole(...manageRoles),
  async (request: AuthenticatedRequest, response) => {
    if (!request.principal) {
      authenticationRequired(response)
      return
    }

    const parsed = createPlanVersionRequestSchema.safeParse(request.body)
    if (!parsed.success) {
      validationError(response, 'Invalid plan version request')
      return
    }

    const { productId } = request.params as { productId: string }
    const result = await createPlanVersion(request.principal, productId, {
      effectiveFrom: parsed.data.effectiveFrom,
      effectiveTo: parsed.data.effectiveTo ?? null,
      benefitRules: parsed.data.benefitRules,
      eligibilityRules: parsed.data.eligibilityRules,
      premiumRules: parsed.data.premiumRules,
    })

    if (!result.ok) {
      notFound(response, 'Product not found')
      return
    }

    response.status(201).json(planVersionSchema.parse(result.version))
  },
)

planVersionsRouter.patch(
  '/:productId/versions/:versionId',
  requireAuth,
  requireRole(...manageRoles),
  async (request: AuthenticatedRequest, response) => {
    if (!request.principal) {
      authenticationRequired(response)
      return
    }

    const parsed = updatePlanVersionRequestSchema.safeParse(request.body)
    if (!parsed.success) {
      validationError(response, 'Invalid plan version update')
      return
    }

    const { productId, versionId } = request.params as { productId: string; versionId: string }
    const { effectiveTo, ...rest } = parsed.data
    const result = await updatePlanVersion(request.principal, productId, versionId, {
      ...rest,
      ...(effectiveTo === undefined ? {} : { effectiveTo: effectiveTo ?? null }),
    })

    if (!result.ok) {
      if (result.reason === 'IMMUTABLE') {
        response.status(409).json({
          error: { code: 'PLAN_VERSION_IMMUTABLE', message: 'Only DRAFT plan versions can be edited' },
        })
        return
      }
      notFound(response, 'Plan version not found')
      return
    }

    response.status(200).json(planVersionSchema.parse(result.version))
  },
)

planVersionsRouter.post(
  '/:productId/versions/:versionId/status',
  requireAuth,
  requireRole(...manageRoles),
  async (request: AuthenticatedRequest, response) => {
    if (!request.principal) {
      authenticationRequired(response)
      return
    }

    const parsed = planVersionStatusRequestSchema.safeParse(request.body)
    if (!parsed.success) {
      validationError(response, 'Invalid status transition')
      return
    }

    const { productId, versionId } = request.params as { productId: string; versionId: string }
    const result = await transitionPlanVersionStatus(
      request.principal,
      productId,
      versionId,
      parsed.data.status,
    )

    if (!result.ok) {
      if (result.reason === 'INVALID_TRANSITION') {
        response.status(409).json({
          error: { code: 'INVALID_VERSION_TRANSITION', message: 'Status transition is not allowed' },
        })
        return
      }
      notFound(response, 'Plan version not found')
      return
    }

    response.status(200).json(planVersionSchema.parse(result.version))
  },
)

planVersionsRouter.delete(
  '/:productId/versions/:versionId',
  requireAuth,
  requireRole(...manageRoles),
  async (request: AuthenticatedRequest, response) => {
    if (!request.principal) {
      authenticationRequired(response)
      return
    }

    const { productId, versionId } = request.params as { productId: string; versionId: string }
    const result = await deletePlanVersion(request.principal, productId, versionId)

    if (!result.ok) {
      if (result.reason === 'IMMUTABLE') {
        response.status(409).json({
          error: { code: 'PLAN_VERSION_IMMUTABLE', message: 'Only DRAFT plan versions can be deleted' },
        })
        return
      }
      notFound(response, 'Plan version not found')
      return
    }

    response.status(204).end()
  },
)
