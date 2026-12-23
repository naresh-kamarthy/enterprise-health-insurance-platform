import { Router, type Response } from 'express'
import {
  cancelCoverageRequestSchema,
  coverageEligibilityQuerySchema,
  coverageEligibilityResponseSchema,
  coverageRenewalDueQuerySchema,
  coverageSchema,
  coveragesResponseSchema,
  createEnrollmentRequestSchema,
  markRenewalNoticeReadResponseSchema,
  reinstateCoverageRequestSchema,
  renewalNoticesQuerySchema,
  renewalNoticesResponseSchema,
  renewalPreviewResponseSchema,
  renewCoverageRequestSchema,
} from '@ehim/contracts'
import { requireAuth } from '../../platform/auth.ts'
import type { AuthenticatedRequest } from '../../platform/auth.ts'
import {
  cancelCoverage,
  checkEligibility,
  enrollFromQuote,
  getCoverage,
  listRenewalNotices,
  listDueRenewals,
  listMyCoverages,
  markRenewalNoticeRead,
  reinstateCoverage,
  renewalPreview,
  renewCoverage,
} from './coverage.service.ts'

export const coverageRouter = Router()

function validationError(response: Response, message: string) {
  response.status(400).json({ error: { code: 'VALIDATION_ERROR', message } })
}

function authenticationRequired(response: Response) {
  response.status(401).json({ error: { code: 'AUTHENTICATION_REQUIRED', message: 'Authentication is required' } })
}

function notFound(response: Response, message: string) {
  response.status(404).json({ error: { code: 'NOT_FOUND', message } })
}

function bearerToken(request: AuthenticatedRequest) {
  const header = request.headers.authorization
  return header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : ''
}

const IDEMPOTENCY_KEY_PATTERN = /^[\w\-.:]{8,128}$/

coverageRouter.post('/enrollments', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const idempotencyKey = request.headers['idempotency-key']
  if (typeof idempotencyKey !== 'string' || !IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)) {
    validationError(response, 'A valid Idempotency-Key header (8-128 chars) is required')
    return
  }

  const parsed = createEnrollmentRequestSchema.safeParse(request.body)
  if (!parsed.success) {
    validationError(response, 'Invalid enrollment request')
    return
  }

  const result = await enrollFromQuote(request.principal, bearerToken(request), idempotencyKey, {
    quoteId: parsed.data.quoteId,
    consents: parsed.data.consents,
  })

  if (!result.ok) {
    switch (result.reason) {
      case 'FORBIDDEN':
        response.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' } })
        return
      case 'PROFILE_NOT_FOUND':
      case 'QUOTE_NOT_FOUND':
        notFound(response, 'Member profile or quote not found')
        return
      case 'QUOTE_NOT_ACCEPTABLE':
        response.status(409).json({
          error: { code: 'QUOTE_NOT_ACCEPTABLE', message: 'The quote is expired or no longer acceptable' },
        })
        return
      case 'UNDERWRITING_PENDING':
        response.status(409).json({
          error: {
            code: 'UNDERWRITING_PENDING',
            message: 'This application is awaiting an underwriting decision',
          },
        })
        return
      case 'UNDERWRITING_DECLINED':
        response.status(409).json({
          error: {
            code: 'UNDERWRITING_DECLINED',
            message: 'This application was declined by underwriting',
          },
        })
        return
      case 'COVERAGE_EXISTS':
        response.status(409).json({
          error: { code: 'COVERAGE_EXISTS', message: 'This quote already has an associated coverage' },
        })
        return
      case 'DOWNSTREAM_UNAVAILABLE':
        response.status(502).json({
          error: { code: 'DOWNSTREAM_UNAVAILABLE', message: 'A required service is unavailable' },
        })
        return
    }
  }

  response.status(result.replayed ? 200 : 201).json(coverageSchema.parse(result.coverage))
})

coverageRouter.get('/me', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const coverages = await listMyCoverages(request.principal)
  response.status(200).json(coveragesResponseSchema.parse({ coverages }))
})

coverageRouter.get('/eligibility', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const parsed = coverageEligibilityQuerySchema.safeParse(request.query)
  if (!parsed.success) {
    validationError(response, 'Invalid eligibility query')
    return
  }

  const result = await checkEligibility(request.principal, bearerToken(request), {
    productId: parsed.data.productId,
    memberId: parsed.data.memberId,
  })

  if (!result.ok) {
    switch (result.reason) {
      case 'FORBIDDEN':
        response.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' } })
        return
      case 'PROFILE_NOT_FOUND':
        notFound(response, 'Member profile not found')
        return
      case 'MEMBER_ID_REQUIRED':
        validationError(response, 'memberId is required for this role')
        return
      case 'DOWNSTREAM_UNAVAILABLE':
        response.status(502).json({
          error: { code: 'DOWNSTREAM_UNAVAILABLE', message: 'A required service is unavailable' },
        })
        return
    }
  }

  response.status(200).json(coverageEligibilityResponseSchema.parse(result.response))
})

coverageRouter.get('/renewals/due', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const parsed = coverageRenewalDueQuerySchema.safeParse(request.query)
  if (!parsed.success) {
    validationError(response, 'Invalid renewal-due query')
    return
  }

  const coverages = await listDueRenewals(request.principal, parsed.data.withinDays)
  if (!coverages) {
    response.status(403).json({ error: { code: 'FORBIDDEN', message: 'Staff role required' } })
    return
  }
  response.status(200).json(coveragesResponseSchema.parse({ coverages }))
})

coverageRouter.get('/renewal-notices', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const parsed = renewalNoticesQuerySchema.safeParse(request.query)
  if (!parsed.success) {
    validationError(response, 'Invalid renewal-notice query')
    return
  }

  const notices = await listRenewalNotices(request.principal, parsed.data.unreadOnly)
  if (!notices) {
    response.status(403).json({ error: { code: 'FORBIDDEN', message: 'Policyholder role required' } })
    return
  }
  response.status(200).json(renewalNoticesResponseSchema.parse({ notices }))
})

coverageRouter.post(
  '/renewal-notices/:noticeId/read',
  requireAuth,
  async (request: AuthenticatedRequest, response) => {
    if (!request.principal) {
      authenticationRequired(response)
      return
    }

    const { noticeId } = request.params as { noticeId: string }
    const notice = await markRenewalNoticeRead(request.principal, noticeId)
    if (!notice) {
      notFound(response, 'Renewal notice not found')
      return
    }
    response.status(200).json(markRenewalNoticeReadResponseSchema.parse({ notice }))
  },
)

coverageRouter.get('/:coverageId/renewal-preview', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const { coverageId } = request.params as { coverageId: string }
  const result = await renewalPreview(request.principal, bearerToken(request), coverageId)

  if (!result.ok) {
    if (result.reason === 'NOT_FOUND') {
      notFound(response, 'Coverage not found')
      return
    }
    if (result.reason === 'FORBIDDEN') {
      response.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' } })
      return
    }
    response.status(502).json({
      error: { code: 'DOWNSTREAM_UNAVAILABLE', message: 'A required service is unavailable' },
    })
    return
  }

  response.status(200).json(renewalPreviewResponseSchema.parse(result.preview))
})

coverageRouter.post('/:coverageId/renew', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const idempotencyKey = request.headers['idempotency-key']
  if (typeof idempotencyKey !== 'string' || !IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)) {
    validationError(response, 'A valid Idempotency-Key header (8-128 chars) is required')
    return
  }

  const parsed = renewCoverageRequestSchema.safeParse(request.body ?? {})
  if (!parsed.success) {
    validationError(response, 'Invalid renewal request')
    return
  }

  const { coverageId } = request.params as { coverageId: string }
  const result = await renewCoverage(
    request.principal,
    bearerToken(request),
    idempotencyKey,
    coverageId,
    parsed.data.consents,
  )

  if (!result.ok) {
    switch (result.reason) {
      case 'FORBIDDEN':
        response.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' } })
        return
      case 'NOT_FOUND':
        notFound(response, 'Coverage not found')
        return
      case 'NOT_RENEWABLE':
      case 'ALREADY_RENEWED':
      case 'RENEWAL_WINDOW_CLOSED':
        response.status(409).json({
          error: { code: 'COVERAGE_NOT_RENEWABLE', message: 'The coverage cannot be renewed in its current state' },
        })
        return
      case 'INELIGIBLE':
        response.status(422).json({
          error: {
            code: 'RENEWAL_INELIGIBLE',
            message: 'One or more members no longer meet the plan eligibility rules',
            issues: result.issues ?? [],
          },
        })
        return
      case 'DOWNSTREAM_UNAVAILABLE':
        response.status(502).json({
          error: { code: 'DOWNSTREAM_UNAVAILABLE', message: 'A required service is unavailable' },
        })
        return
    }
  }

  response.status(result.replayed ? 200 : 201).json(coverageSchema.parse(result.coverage))
})

function policyTransitionError(
  response: Response,
  reason:
    | 'FORBIDDEN'
    | 'NOT_FOUND'
    | 'NOT_CANCELLABLE'
    | 'REINSTATEMENT_WINDOW_CLOSED'
    | 'OPEN_INTAKE'
    | 'DOWNSTREAM_UNAVAILABLE',
) {
  switch (reason) {
    case 'FORBIDDEN':
      response.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' } })
      return
    case 'NOT_FOUND':
      notFound(response, 'Coverage not found')
      return
    case 'REINSTATEMENT_WINDOW_CLOSED':
      response.status(409).json({
        error: { code: 'REINSTATEMENT_WINDOW_CLOSED', message: 'The reinstatement window has closed' },
      })
      return
    case 'OPEN_INTAKE':
      response.status(409).json({
        error: {
          code: 'OPEN_CLAIMS_PRESENT',
          message: 'Cannot cancel while claims or prior authorizations are still open',
        },
      })
      return
    case 'DOWNSTREAM_UNAVAILABLE':
      response.status(502).json({
        error: { code: 'DOWNSTREAM_UNAVAILABLE', message: 'A required service is unavailable' },
      })
      return
    default:
      response.status(409).json({
        error: { code: 'COVERAGE_NOT_CANCELLABLE', message: 'The coverage cannot be cancelled in its current state' },
      })
      return
  }
}

coverageRouter.post('/:coverageId/cancel', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const parsed = cancelCoverageRequestSchema.safeParse(request.body ?? {})
  if (!parsed.success) {
    validationError(response, 'Invalid cancellation request')
    return
  }

  const { coverageId } = request.params as { coverageId: string }
  const result = await cancelCoverage(
    request.principal,
    bearerToken(request),
    coverageId,
    parsed.data,
  )
  if (!result.ok) {
    policyTransitionError(response, result.reason)
    return
  }

  response.status(200).json(coverageSchema.parse(result.coverage))
})

coverageRouter.post('/:coverageId/reinstate', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const parsed = reinstateCoverageRequestSchema.safeParse(request.body ?? {})
  if (!parsed.success) {
    validationError(response, 'Invalid reinstatement request')
    return
  }

  const { coverageId } = request.params as { coverageId: string }
  const result = await reinstateCoverage(request.principal, coverageId, parsed.data)
  if (!result.ok) {
    policyTransitionError(response, result.reason)
    return
  }

  response.status(200).json(coverageSchema.parse(result.coverage))
})

coverageRouter.get('/:coverageId', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const { coverageId } = request.params as { coverageId: string }
  const coverage = await getCoverage(request.principal, coverageId)
  if (!coverage) {
    notFound(response, 'Coverage not found')
    return
  }

  response.status(200).json(coverageSchema.parse(coverage))
})
