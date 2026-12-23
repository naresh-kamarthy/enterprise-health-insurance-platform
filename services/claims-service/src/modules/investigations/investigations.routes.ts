import { Router, type Response } from 'express'
import {
  addInvestigationFindingRequestSchema,
  closeInvestigationRequestSchema,
  createInvestigationRequestSchema,
  investigationQuerySchema,
  investigationSchema,
  investigationsResponseSchema,
  setInvestigationRecommendationRequestSchema,
} from '@ehim/contracts'
import { requireAuth } from '../../platform/auth.ts'
import type { AuthenticatedRequest } from '../../platform/auth.ts'
import {
  addInvestigationFinding,
  closeInvestigation,
  createInvestigation,
  getInvestigation,
  listInvestigations,
  setInvestigationRecommendation,
  startInvestigation,
} from './investigations.service.ts'

export const investigationsRouter = Router()

const IDEMPOTENCY_KEY_PATTERN = /^[\w\-.:]{8,128}$/

function bearerToken(request: AuthenticatedRequest) {
  const header = request.headers.authorization
  return header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : ''
}

function validationError(response: Response, message: string) {
  response.status(400).json({ error: { code: 'VALIDATION_ERROR', message } })
}

function authenticationRequired(response: Response) {
  response.status(401).json({ error: { code: 'AUTHENTICATION_REQUIRED', message: 'Authentication is required' } })
}

function notFound(response: Response, message: string) {
  response.status(404).json({ error: { code: 'NOT_FOUND', message } })
}
/**
 * Handle investigation-related errors by sending appropriate HTTP responses.
 * @param response - The Express response object.
 * @param reason - The reason for the error, which determines the response status and message.
 */
function investigationError(response: Response, reason: string) {
  switch (reason) {
    case 'FORBIDDEN':
      response.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' } })
      return
    case 'NOT_FOUND':
    case 'SUBJECT_NOT_FOUND':
    case 'SIGNAL_NOT_FOUND':
      notFound(response, 'Referenced resource not found')
      return
    case 'DUPLICATE_INVESTIGATION':
      response.status(409).json({
        error: { code: 'DUPLICATE_INVESTIGATION', message: 'An open investigation already exists for this subject' },
      })
      return
    case 'INVALID_STATE':
      response.status(409).json({
        error: { code: 'INVALID_STATE', message: 'The investigation is not in a valid state for this operation' },
      })
      return
    case 'ALREADY_ASSIGNED':
      response.status(409).json({
        error: { code: 'ALREADY_ASSIGNED', message: 'The investigation is assigned to another reviewer' },
      })
      return
    case 'NOT_STARTED':
      response.status(409).json({
        error: { code: 'NOT_STARTED', message: 'Start the investigation before recording findings' },
      })
      return
    case 'SIGNAL_NOT_SUPPORTED':
      response.status(422).json({
        error: { code: 'SIGNAL_NOT_SUPPORTED', message: 'Signal disposition is only supported for claims' },
      })
      return
    default:
      response.status(500).json({
        error: { code: 'INTERNAL_ERROR', message: 'Unexpected investigation error' },
      })
  }
}

/**
 * Handle investigation-related errors by sending appropriate HTTP responses.
 * @param response - The Express response object.
 * @param reason - The reason for the error, which determines the response status and message.
 */
investigationsRouter.post('/', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const idempotencyKey = request.headers['idempotency-key']
  if (typeof idempotencyKey !== 'string' || !IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)) {
    validationError(response, 'A valid Idempotency-Key header (8-128 chars) is required')
    return
  }

  const parsed = createInvestigationRequestSchema.safeParse(request.body)
  if (!parsed.success) {
    validationError(response, 'Invalid investigation request')
    return
  }

  const result = await createInvestigation(request.principal, idempotencyKey, parsed.data)
  if (!result.ok) {
    investigationError(response, result.reason)
    return
  }

  response
    .status(result.replayed ? 200 : 201)
    .json(investigationSchema.parse(result.investigation))
})

/**
 * List investigations with optional filtering and pagination.
 * Requires authentication and appropriate role.
 */
investigationsRouter.get('/', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const parsed = investigationQuerySchema.safeParse(request.query)
  if (!parsed.success) {
    validationError(response, 'Invalid investigation query')
    return
  }

  const investigations = await listInvestigations(request.principal, parsed.data)
  if (!investigations) {
    response.status(403).json({
      error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' },
    })
    return
  }

  response.status(200).json(investigationsResponseSchema.parse({ investigations }))
})

/**
 * Retrieve a specific investigation by its ID.
 * Requires authentication and appropriate role.
 */
investigationsRouter.get('/:investigationId', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const { investigationId } = request.params as { investigationId: string }
  const investigation = await getInvestigation(request.principal, investigationId)
  if (!investigation) {
    notFound(response, 'Investigation not found')
    return
  }

  response.status(200).json(investigationSchema.parse(investigation))
})

/**
 * Start an investigation by its ID.
 * Requires authentication and appropriate role.
 */
investigationsRouter.post(
  '/:investigationId/start',
  requireAuth,
  async (request: AuthenticatedRequest, response) => {
    if (!request.principal) {
      authenticationRequired(response)
      return
    }

    const { investigationId } = request.params as { investigationId: string }
    const result = await startInvestigation(request.principal, investigationId)
    if (!result.ok) {
      investigationError(response, result.reason)
      return
    }

    response.status(200).json(investigationSchema.parse(result.investigation))
  },
)

/**
 * Add a finding to an investigation.
 * Requires authentication and appropriate role.
 */
investigationsRouter.post(
  '/:investigationId/findings',
  requireAuth,
  async (request: AuthenticatedRequest, response) => {
    if (!request.principal) {
      authenticationRequired(response)
      return
    }

    const parsed = addInvestigationFindingRequestSchema.safeParse(request.body)
    if (!parsed.success) {
      validationError(response, 'Invalid investigation finding')
      return
    }

    const { investigationId } = request.params as { investigationId: string }
    const result = await addInvestigationFinding(
      request.principal,
      investigationId,
      parsed.data,
      bearerToken(request),
    )
    if (!result.ok) {
      investigationError(response, result.reason)
      return
    }

    response.status(200).json(investigationSchema.parse(result.investigation))
  },
)

/**
 * Set a recommendation for an investigation.
 * Requires authentication and appropriate role.
 */
investigationsRouter.post(
  '/:investigationId/recommendation',
  requireAuth,
  async (request: AuthenticatedRequest, response) => {
    if (!request.principal) {
      authenticationRequired(response)
      return
    }

    const parsed = setInvestigationRecommendationRequestSchema.safeParse(request.body)
    if (!parsed.success) {
      validationError(response, 'Invalid investigation recommendation')
      return
    }

    const { investigationId } = request.params as { investigationId: string }
    const result = await setInvestigationRecommendation(
      request.principal,
      investigationId,
      parsed.data,
    )
    if (!result.ok) {
      investigationError(response, result.reason)
      return
    }

    response.status(200).json(investigationSchema.parse(result.investigation))
  },
)

/**
 * Close an investigation.
 * Requires authentication and appropriate role.
 */
investigationsRouter.post(
  '/:investigationId/close',
  requireAuth,
  async (request: AuthenticatedRequest, response) => {
    if (!request.principal) {
      authenticationRequired(response)
      return
    }

    const parsed = closeInvestigationRequestSchema.safeParse(request.body)
    if (!parsed.success) {
      validationError(response, 'Invalid investigation close request')
      return
    }

    const { investigationId } = request.params as { investigationId: string }
    const result = await closeInvestigation(
      request.principal,
      investigationId,
      parsed.data,
    )
    if (!result.ok) {
      investigationError(response, result.reason)
      return
    }

    response.status(200).json(investigationSchema.parse(result.investigation))
  },
)
