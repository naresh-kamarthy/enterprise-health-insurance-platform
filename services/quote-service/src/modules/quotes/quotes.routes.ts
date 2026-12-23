import { Router, type Response } from 'express'
import {
  createQuoteRequestSchema,
  premiumRatingSchema,
  quoteSchema,
  quotesResponseSchema,
  rateQuoteRequestSchema,
} from '@ehim/contracts'
import { requireAuth, requireRole } from '../../platform/auth.ts'
import type { AuthenticatedRequest } from '../../platform/auth.ts'
import { acceptQuote, createQuote, getQuote, listQuotes, rateMembers } from './quotes.service.ts'

export const quotesRouter = Router()

const quoteRoles = ['POLICYHOLDER', 'AGENT', 'PLATFORM_ADMIN'] as const
const rateRoles = ['POLICYHOLDER', 'AGENT', 'PROVIDER_STAFF', 'PLATFORM_ADMIN'] as const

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

quotesRouter.post('/', requireAuth, requireRole(...quoteRoles), async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const parsed = createQuoteRequestSchema.safeParse(request.body)
  if (!parsed.success) {
    validationError(response, 'Invalid quote request')
    return
  }

  const result = await createQuote(request.principal, bearerToken(request), {
    productId: parsed.data.productId,
    planVersionId: parsed.data.planVersionId,
    memberRefs: parsed.data.memberRefs,
    memberId: parsed.data.memberId,
    agentId: parsed.data.agentId,
    referForUnderwriting: parsed.data.referForUnderwriting,
  })

  if (!result.ok) {
    switch (result.reason) {
      case 'FORBIDDEN':
        response.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' } })
        return
      case 'PROFILE_NOT_FOUND':
        notFound(response, 'Member profile not found')
        return
      case 'PRODUCT_NOT_FOUND':
      case 'VERSION_NOT_FOUND':
        notFound(response, 'Product or plan version not found')
        return
      case 'PRODUCT_NOT_ACTIVE':
      case 'VERSION_NOT_ACTIVE':
      case 'NO_ACTIVE_VERSION':
        response.status(409).json({
          error: { code: 'PLAN_NOT_QUOTABLE', message: 'The selected plan is not currently available for quotes' },
        })
        return
      case 'UNKNOWN_MEMBER_REF':
        validationError(response, 'One or more member references are invalid')
        return
      case 'INELIGIBLE':
        response.status(422).json({
          error: {
            code: 'QUOTE_INELIGIBLE',
            message: 'One or more members do not meet the plan eligibility rules',
            issues: result.issues ?? [],
          },
        })
        return
      case 'AGENT_NOT_FOUND':
        notFound(response, 'Agent not found or not active')
        return
      case 'AGENT_LICENSE_EXPIRED':
        response.status(409).json({
          error: { code: 'LICENSE_EXPIRED', message: 'The agent license has expired — renew it before creating quotes' },
        })
        return
      case 'AGENT_REQUIRED':
        response.status(403).json({
          error: {
            code: 'AGENT_REQUIRED',
            message: 'An agent must be assigned to your account before you can get a quote',
          },
        })
        return
      case 'MEMBER_ID_REQUIRED':
        validationError(response, 'Select a member to quote for')
        return
      case 'DOWNSTREAM_UNAVAILABLE':
        response.status(502).json({
          error: { code: 'DOWNSTREAM_UNAVAILABLE', message: 'A required service is unavailable' },
        })
        return
    }
  }

  response.status(201).json(quoteSchema.parse(result.quote))
})

quotesRouter.post('/rate', requireAuth, requireRole(...rateRoles), async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const parsed = rateQuoteRequestSchema.safeParse(request.body)
  if (!parsed.success) {
    validationError(response, 'Invalid rating request')
    return
  }

  const result = await rateMembers(request.principal, bearerToken(request), parsed.data)

  if (!result.ok) {
    switch (result.reason) {
      case 'FORBIDDEN':
        response.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' } })
        return
      case 'PRODUCT_NOT_FOUND':
      case 'VERSION_NOT_FOUND':
        notFound(response, 'Product or plan version not found')
        return
      case 'PRODUCT_NOT_ACTIVE':
      case 'VERSION_NOT_ACTIVE':
      case 'NO_ACTIVE_VERSION':
        response.status(409).json({
          error: { code: 'PLAN_NOT_QUOTABLE', message: 'The selected plan is not currently available for rating' },
        })
        return
      case 'DOWNSTREAM_UNAVAILABLE':
        response.status(502).json({
          error: { code: 'DOWNSTREAM_UNAVAILABLE', message: 'A required service is unavailable' },
        })
        return
    }
  }

  response.status(200).json(premiumRatingSchema.parse(result.rating))
})

quotesRouter.get('/', requireAuth, requireRole(...quoteRoles), async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const quotes = await listQuotes(request.principal, bearerToken(request))
  response.status(200).json(quotesResponseSchema.parse({ quotes }))
})

quotesRouter.post('/:quoteId/accept', requireAuth, requireRole(...quoteRoles), async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const { quoteId } = request.params as { quoteId: string }
  const result = await acceptQuote(request.principal, quoteId)

  if (!result.ok) {
    if (result.reason === 'NOT_FOUND') {
      notFound(response, 'Quote not found')
      return
    }
    response.status(409).json({
      error: { code: 'QUOTE_NOT_ACCEPTABLE', message: 'The quote is expired or no longer acceptable' },
    })
    return
  }

  response.status(200).json(quoteSchema.parse(result.quote))
})

quotesRouter.get('/:quoteId', requireAuth, requireRole(...quoteRoles), async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const { quoteId } = request.params as { quoteId: string }
  const quote = await getQuote(request.principal, quoteId, bearerToken(request))
  if (!quote) {
    notFound(response, 'Quote not found')
    return
  }

  response.status(200).json(quoteSchema.parse(quote))
})
