import { Router, type Response } from 'express'
import { memberEventsQuerySchema, memberEventsResponseSchema } from '@ehim/contracts'
import { requireAuth, requireRole } from '../../platform/auth.ts'
import type { AuthenticatedRequest } from '../../platform/auth.ts'
import { listMyEvents } from './eventInbox.service.ts'

export const eventInboxRouter = Router()

const memberRoles = ['POLICYHOLDER'] as const

function validationError(response: Response, message: string) {
  response.status(400).json({ error: { code: 'VALIDATION_ERROR', message } })
}

function authenticationRequired(response: Response) {
  response.status(401).json({
    error: { code: 'AUTHENTICATION_REQUIRED', message: 'Authentication is required' },
  })
}

function notFound(response: Response, message: string) {
  response.status(404).json({ error: { code: 'NOT_FOUND', message } })
}

eventInboxRouter.get(
  '/me/events',
  requireAuth,
  requireRole(...memberRoles),
  async (request: AuthenticatedRequest, response) => {
    if (!request.principal) {
      authenticationRequired(response)
      return
    }

    const parsed = memberEventsQuerySchema.safeParse(request.query)
    if (!parsed.success) {
      validationError(response, 'Invalid events query')
      return
    }

    const events = await listMyEvents(
      request.principal,
      parsed.data.limit ?? 50,
    )
    if (!events) {
      notFound(response, 'Member profile not found')
      return
    }

    response.status(200).json(memberEventsResponseSchema.parse({ events }))
  },
)
