import { Router, type Response } from 'express'
import {
  underwritingCasesQuerySchema,
  underwritingCasesResponseSchema,
  underwritingCaseSchema,
  underwritingDecisionRequestSchema,
} from '@ehim/contracts'
import { requireAuth } from '../../platform/auth.ts'
import type { AuthenticatedRequest } from '../../platform/auth.ts'
import { decideCase, getCase, listCases, startReview } from './underwriting.service.ts'

export const underwritingRouter = Router()

function validationError(response: Response, message: string) {
  response.status(400).json({ error: { code: 'VALIDATION_ERROR', message } })
}

function authenticationRequired(response: Response) {
  response.status(401).json({ error: { code: 'AUTHENTICATION_REQUIRED', message: 'Authentication is required' } })
}

function notFound(response: Response, message: string) {
  response.status(404).json({ error: { code: 'NOT_FOUND', message } })
}

function forbidden(response: Response) {
  response.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' } })
}

function invalidState(response: Response, message: string) {
  response.status(409).json({ error: { code: 'INVALID_STATE', message } })
}

underwritingRouter.get('/cases', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const parsed = underwritingCasesQuerySchema.safeParse(request.query)
  if (!parsed.success) {
    validationError(response, 'Invalid underwriting cases query')
    return
  }

  const result = await listCases(request.principal, parsed.data)
  if (!result.ok) {
    forbidden(response)
    return
  }

  response.status(200).json(underwritingCasesResponseSchema.parse({ cases: result.cases }))
})

underwritingRouter.get('/cases/:caseId', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const { caseId } = request.params as { caseId: string }
  const underwritingCase = await getCase(request.principal, caseId)
  if (!underwritingCase) {
    notFound(response, 'Underwriting case not found')
    return
  }
  if ('reason' in underwritingCase) {
    forbidden(response)
    return
  }

  response.status(200).json(underwritingCaseSchema.parse(underwritingCase))
})

underwritingRouter.post('/cases/:caseId/start', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const { caseId } = request.params as { caseId: string }
  const result = await startReview(request.principal, caseId)

  if (!result.ok) {
    switch (result.reason) {
      case 'FORBIDDEN':
        forbidden(response)
        return
      case 'NOT_FOUND':
        notFound(response, 'Underwriting case not found')
        return
      case 'INVALID_STATE':
        invalidState(response, 'The case is not awaiting review')
        return
    }
  }

  response.status(200).json(underwritingCaseSchema.parse(result.underwritingCase))
})

underwritingRouter.post('/cases/:caseId/decision', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const { caseId } = request.params as { caseId: string }
  const parsed = underwritingDecisionRequestSchema.safeParse(request.body)
  if (!parsed.success) {
    validationError(response, 'Invalid underwriting decision')
    return
  }

  const result = await decideCase(request.principal, caseId, parsed.data)

  if (!result.ok) {
    switch (result.reason) {
      case 'FORBIDDEN':
        forbidden(response)
        return
      case 'NOT_FOUND':
        notFound(response, 'Underwriting case not found')
        return
      case 'INVALID_STATE':
        invalidState(response, 'The case is not under review')
        return
    }
  }

  response.status(200).json(underwritingCaseSchema.parse(result.underwritingCase))
})
