import { Router, type Response } from 'express'
import {
  adjudicateQueueRequestSchema,
  claimAdjudicationRequestSchema,
  claimAdjudicationResultSchema,
  claimDecisionRequestSchema,
  claimQuerySchema,
  claimSchema,
  claimsResponseSchema,
  createClaimRequestSchema,
  createPriorAuthorizationRequestSchema,
  priorAuthorizationDecisionRequestSchema,
  priorAuthorizationQuerySchema,
  priorAuthorizationSchema,
  priorAuthorizationsResponseSchema,
  reviewQueueQuerySchema,
  reviewQueueResponseSchema,
  coverageClaimSummarySchema,
  coverageOpenIntakeSchema,
} from '@ehim/contracts'
import { requireAuth } from '../../platform/auth.ts'
import type { AuthenticatedRequest } from '../../platform/auth.ts'
import {
  adjudicateClaim,
  adjudicateReviewQueue,
  decideClaim,
  decidePriorAuthorization,
  getClaim,
  getCoverageClaimSummary,
  getCoverageOpenIntake,
  getPriorAuthorization,
  getReviewQueue,
  listClaims,
  listPriorAuthorizations,
  registerClaim,
  startClaimReview,
  startPriorAuthorizationReview,
  submitPriorAuthorization,
} from './intake.service.ts'

export const priorAuthorizationRouter = Router()
export const claimRouter = Router()
export const reviewRouter = Router()

const IDEMPOTENCY_KEY_PATTERN = /^[\w\-.:]{8,128}$/
const DEFAULT_QUEUE_LIMIT = 50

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
 * Extracts the bearer token from the Authorization header of the request.
 * @param request - The authenticated request object.
 * @returns The bearer token if present, otherwise an empty string.
 */
function bearerToken(request: AuthenticatedRequest) {
  const header = request.headers.authorization
  return header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : ''
}

/** * Validates the presence and format of the Idempotency-Key header in the request.
 * @param request - The authenticated request object.
 * @param response - The response object to send validation errors.
 * @returns The idempotency key if valid, otherwise undefined.
 */
function requireIdempotencyKey(request: AuthenticatedRequest, response: Response) {
  const idempotencyKey = request.headers['idempotency-key']
  if (typeof idempotencyKey !== 'string' || !IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)) {
    validationError(response, 'A valid Idempotency-Key header (8-128 chars) is required')
    return undefined
  }
  return idempotencyKey
}

/** * Sends an appropriate HTTP error response based on the given reason.
 * @param response - The response object to send the error.
 * @param reason - The reason for the error, used to determine the HTTP status and message.
 */
function intakeError(response: Response, reason: string) {
  switch (reason) {
    case 'FORBIDDEN':
      response.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' } })
      return
    case 'PROVIDER_ORG_NOT_FOUND':
    case 'COVERAGE_NOT_FOUND':
    case 'PRIOR_AUTHORIZATION_NOT_FOUND':
    case 'NOT_FOUND':
      notFound(response, 'Referenced resource not found')
      return
    case 'COVERAGE_NOT_ACTIVE':
      response.status(409).json({
        error: { code: 'COVERAGE_NOT_ACTIVE', message: 'The coverage is not active for this service date' },
      })
      return
    case 'SERVICE_DATE_OUT_OF_COVERAGE':
      response.status(422).json({
        error: { code: 'SERVICE_DATE_OUT_OF_COVERAGE', message: 'The service date falls outside the coverage period' },
      })
      return
    case 'WAITING_PERIOD_NOT_MET':
      response.status(422).json({
        error: { code: 'WAITING_PERIOD_NOT_MET', message: 'The service date falls within the plan waiting period' },
      })
      return
    case 'INVALID_DATE_RANGE':
      validationError(response, 'serviceDateTo must not be earlier than serviceDateFrom')
      return
    case 'INVALID_COVERED_MEMBER':
      response.status(422).json({
        error: { code: 'INVALID_COVERED_MEMBER', message: 'The covered member is not part of this coverage' },
      })
      return
    case 'PRIOR_AUTHORIZATION_MISMATCH':
      response.status(422).json({
        error: { code: 'PRIOR_AUTHORIZATION_MISMATCH', message: 'The prior authorization does not belong to this member and coverage' },
      })
      return
    case 'DUPLICATE_SUBMISSION':
      response.status(409).json({
        error: { code: 'DUPLICATE_SUBMISSION', message: 'An equivalent open request already exists' },
      })
      return
    case 'INVALID_STATE':
      response.status(409).json({
        error: { code: 'INVALID_STATE', message: 'The request is not in a reviewable state' },
      })
      return
    case 'SEPARATION_OF_DUTIES':
      response.status(403).json({
        error: { code: 'SEPARATION_OF_DUTIES', message: 'The submitter cannot review their own request' },
      })
      return
    case 'INVALID_APPROVED_AMOUNT':
      response.status(422).json({
        error: { code: 'INVALID_APPROVED_AMOUNT', message: 'The approved amount is inconsistent with the decision' },
      })
      return
    case 'APPROVED_AMOUNT_EXCEEDS_REQUEST':
      response.status(422).json({
        error: { code: 'APPROVED_AMOUNT_EXCEEDS_REQUEST', message: 'The approved amount exceeds the requested amount' },
      })
      return
    case 'APPROVAL_LIMIT_EXCEEDED':
      response.status(403).json({
        error: { code: 'APPROVAL_LIMIT_EXCEEDED', message: 'The approved amount exceeds the reviewer approval limit' },
      })
      return
    case 'EXCEEDS_SUM_INSURED':
      response.status(422).json({
        error: { code: 'EXCEEDS_SUM_INSURED', message: 'The approved amount exceeds the plan sum insured' },
      })
      return
    default:
      response.status(502).json({
        error: { code: 'DOWNSTREAM_UNAVAILABLE', message: 'A required service is unavailable' },
      })
      return
  }
}

/** * Registers the intake routes for prior authorizations, claims, and reviews.
 * @param router - The Express router to register the routes on.
 */
priorAuthorizationRouter.post('/', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const idempotencyKey = requireIdempotencyKey(request, response)
  if (!idempotencyKey) return

  const parsed = createPriorAuthorizationRequestSchema.safeParse(request.body)
  if (!parsed.success) {
    validationError(response, 'Invalid prior authorization request')
    return
  }

  const result = await submitPriorAuthorization(
    request.principal,
    bearerToken(request),
    idempotencyKey,
    parsed.data,
  )

  if (!result.ok) {
    intakeError(response, result.reason)
    return
  }

  response
    .status(result.replayed ? 200 : 201)
    .json(priorAuthorizationSchema.parse(result.priorAuthorization))
})

/** * Retrieves a list of prior authorizations based on the query parameters.
 * @param request - The authenticated request object containing query parameters.
 * @param response - The response object to send the list of prior authorizations.
 */
priorAuthorizationRouter.get('/', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const parsed = priorAuthorizationQuerySchema.safeParse(request.query)
  if (!parsed.success) {
    validationError(response, 'Invalid prior authorization query')
    return
  }

  const priorAuthorizations = await listPriorAuthorizations(
    request.principal,
    bearerToken(request),
    parsed.data,
  )
  response
    .status(200)
    .json(priorAuthorizationsResponseSchema.parse({ priorAuthorizations }))
})

/** * Retrieves a specific prior authorization by its ID.
 * @param request - The authenticated request object containing the prior authorization ID.
 * @param response - The response object to send the prior authorization details.
 */
priorAuthorizationRouter.get('/:priorAuthorizationId', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const { priorAuthorizationId } = request.params as { priorAuthorizationId: string }
  const priorAuthorization = await getPriorAuthorization(
    request.principal,
    bearerToken(request),
    priorAuthorizationId,
  )
  if (!priorAuthorization) {
    notFound(response, 'Prior authorization not found')
    return
  }

  response.status(200).json(priorAuthorizationSchema.parse(priorAuthorization))
})

/** * Retrieves a specific claim by its ID.
 * @param request - The authenticated request object containing the claim ID.
 * @param response - The response object to send the claim details.
 */
claimRouter.post('/', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const idempotencyKey = requireIdempotencyKey(request, response)
  if (!idempotencyKey) return

  const parsed = createClaimRequestSchema.safeParse(request.body)
  if (!parsed.success) {
    validationError(response, 'Invalid claim request')
    return
  }

  const result = await registerClaim(
    request.principal,
    bearerToken(request),
    idempotencyKey,
    parsed.data,
  )

  if (!result.ok) {
    intakeError(response, result.reason)
    return
  }

  response.status(result.replayed ? 200 : 201).json(claimSchema.parse(result.claim))
})

/** * Retrieves a list of claims based on the query parameters.
 * @param request - The authenticated request object containing query parameters.
 * @param response - The response object to send the list of claims.
 */
claimRouter.get('/', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const parsed = claimQuerySchema.safeParse(request.query)
  if (!parsed.success) {
    validationError(response, 'Invalid claim query')
    return
  }

  const claims = await listClaims(request.principal, bearerToken(request), parsed.data)
  response.status(200).json(claimsResponseSchema.parse({ claims }))
})

/** * Retrieves the plan terms and claims position for a coverage.
 * @param request - The authenticated request object containing the coverage ID.
 * @param response - The response object to send the coverage claim summary.
 */
claimRouter.get(
  '/coverages/:coverageId/summary',
  requireAuth,
  async (request: AuthenticatedRequest, response) => {
    if (!request.principal) {
      authenticationRequired(response)
      return
    }

    const { coverageId } = request.params as { coverageId: string }
    const result = await getCoverageClaimSummary(
      request.principal,
      bearerToken(request),
      coverageId,
    )
    if (!result.ok) {
      if (result.reason === 'FORBIDDEN') {
        response.status(403).json({
          error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' },
        })
        return
      }
      if (result.reason === 'NOT_FOUND') {
        notFound(response, 'Coverage not found')
        return
      }
      response.status(502).json({
        error: { code: 'DOWNSTREAM_UNAVAILABLE', message: 'A required service is unavailable' },
      })
      return
    }

    response.status(200).json(coverageClaimSummarySchema.parse(result.summary))
  },
)

/** * Counts open claims and prior authorizations for a coverage. Used by
 * coverage-service to block policy cancellation while intake is in flight.
 * @param request - The authenticated request object containing the coverage ID.
 * @param response - The response object to send the open-intake counts.
 */
claimRouter.get(
  '/coverages/:coverageId/open-intake',
  requireAuth,
  async (request: AuthenticatedRequest, response) => {
    if (!request.principal) {
      authenticationRequired(response)
      return
    }

    const { coverageId } = request.params as { coverageId: string }
    const result = await getCoverageOpenIntake(
      request.principal,
      bearerToken(request),
      coverageId,
    )
    if (!result.ok) {
      if (result.reason === 'FORBIDDEN') {
        response.status(403).json({
          error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' },
        })
        return
      }
      if (result.reason === 'NOT_FOUND') {
        notFound(response, 'Coverage not found')
        return
      }
      response.status(502).json({
        error: { code: 'DOWNSTREAM_UNAVAILABLE', message: 'A required service is unavailable' },
      })
      return
    }

    response.status(200).json(coverageOpenIntakeSchema.parse(result.intake))
  },
)

/** * Retrieves a specific claim by its ID.
 * @param request - The authenticated request object containing the claim ID.
 * @param response - The response object to send the claim details.
 */
claimRouter.get('/:claimId', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const { claimId } = request.params as { claimId: string }
  const claim = await getClaim(request.principal, bearerToken(request), claimId)
  if (!claim) {
    notFound(response, 'Claim not found')
    return
  }

  response.status(200).json(claimSchema.parse(claim))
})

/** * Starts the review process for a specific prior authorization.
 * @param request - The authenticated request object containing the prior authorization ID.
 * @param response - The response object to send the updated prior authorization details.
 */
priorAuthorizationRouter.post(
  '/:priorAuthorizationId/review/start',
  requireAuth,
  async (request: AuthenticatedRequest, response) => {
    if (!request.principal) {
      authenticationRequired(response)
      return
    }

    const { priorAuthorizationId } = request.params as { priorAuthorizationId: string }
    const result = await startPriorAuthorizationReview(request.principal, priorAuthorizationId)
    if (!result.ok) {
      intakeError(response, result.reason)
      return
    }

    response.status(200).json(priorAuthorizationSchema.parse(result.priorAuthorization))
  },
)

/** * Submits a decision for a specific prior authorization.
 * @param request - The authenticated request object containing the prior authorization ID and decision data.
 * @param response - The response object to send the updated prior authorization details.
 */
priorAuthorizationRouter.post(
  '/:priorAuthorizationId/decision',
  requireAuth,
  async (request: AuthenticatedRequest, response) => {
    if (!request.principal) {
      authenticationRequired(response)
      return
    }

    const parsed = priorAuthorizationDecisionRequestSchema.safeParse(request.body)
    if (!parsed.success) {
      validationError(response, 'Invalid prior authorization decision')
      return
    }

    const { priorAuthorizationId } = request.params as { priorAuthorizationId: string }
    const result = await decidePriorAuthorization(
      request.principal,
      bearerToken(request),
      priorAuthorizationId,
      parsed.data,
    )
    if (!result.ok) {
      intakeError(response, result.reason)
      return
    }

    response.status(200).json(priorAuthorizationSchema.parse(result.priorAuthorization))
  },
)

/** * Starts the review process for a specific claim.
 * @param request - The authenticated request object containing the claim ID.
 * @param response - The response object to send the updated claim details.
 */
claimRouter.post('/:claimId/review/start', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const { claimId } = request.params as { claimId: string }
  const result = await startClaimReview(request.principal, claimId)
  if (!result.ok) {
    intakeError(response, result.reason)
    return
  }

  response.status(200).json(claimSchema.parse(result.claim))
})

/** * Runs the auto-adjudication engine for a specific claim. With
 * `dryRun: true` the engine reports its outcome without persisting a
 * decision; otherwise the claim is approved, partially approved, or moved
 * into human review.
 * @param request - The authenticated request object containing the claim ID.
 * @param response - The response object to send the adjudication result.
 */
claimRouter.post(
  '/:claimId/adjudicate',
  requireAuth,
  async (request: AuthenticatedRequest, response) => {
    if (!request.principal) {
      authenticationRequired(response)
      return
    }

    const parsed = claimAdjudicationRequestSchema.safeParse(request.body ?? {})
    if (!parsed.success) {
      validationError(response, 'Invalid adjudication request')
      return
    }

    const { claimId } = request.params as { claimId: string }
    const result = await adjudicateClaim(
      request.principal,
      bearerToken(request),
      claimId,
      parsed.data,
    )
    if (!result.ok) {
      intakeError(response, result.reason)
      return
    }

    response.status(200).json(
      claimAdjudicationResultSchema.parse({
        claim: result.claim,
        outcome: result.outcome,
        reasons: result.reasons,
        applied: result.applied,
      }),
    )
  },
)

/** * Submits a decision for a specific claim.
 * @param request - The authenticated request object containing the claim ID and decision data.
 * @param response - The response object to send the updated claim details.
 */
claimRouter.post('/:claimId/decision', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const parsed = claimDecisionRequestSchema.safeParse(request.body)
  if (!parsed.success) {
    validationError(response, 'Invalid claim decision')
    return
  }

  const { claimId } = request.params as { claimId: string }
  const result = await decideClaim(
    request.principal,
    bearerToken(request),
    claimId,
    parsed.data,
  )
  if (!result.ok) {
    intakeError(response, result.reason)
    return
  }

  response.status(200).json(claimSchema.parse(result.claim))
})

/** * Sweeps the RECEIVED claim queue through the auto-adjudication engine.
 * Returns the claims the engine decided; escalated claims stay in the
 * review queue unchanged.
 * @param request - The authenticated request object containing the batch limit.
 * @param response - The response object to send the adjudicated claims.
 */
reviewRouter.post('/adjudicate', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const parsed = adjudicateQueueRequestSchema.safeParse(request.body ?? {})
  if (!parsed.success) {
    validationError(response, 'Invalid adjudication queue request')
    return
  }

  const result = await adjudicateReviewQueue(
    request.principal,
    bearerToken(request),
    parsed.data.limit ?? DEFAULT_QUEUE_LIMIT,
  )
  if (!result.ok) {
    intakeError(response, result.reason)
    return
  }

  response.status(200).json(claimsResponseSchema.parse({ claims: result.claims }))
})

/** * Retrieves the review queue for the authenticated user.
 * @param request - The authenticated request object containing query parameters.
 * @param response - The response object to send the review queue.
 */
reviewRouter.get('/queue', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const parsed = reviewQueueQuerySchema.safeParse(request.query)
  if (!parsed.success) {
    validationError(response, 'Invalid review queue query')
    return
  }

  const queue = await getReviewQueue(
    request.principal,
    parsed.data.limit ?? DEFAULT_QUEUE_LIMIT,
  )
  if (!queue) {
    response.status(403).json({
      error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' },
    })
    return
  }

  response.status(200).json(reviewQueueResponseSchema.parse(queue))
})
