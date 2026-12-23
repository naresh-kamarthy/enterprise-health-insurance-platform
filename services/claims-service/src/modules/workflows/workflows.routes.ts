import { Router, type Response } from 'express'
import {
  triggerWorkflowRequestSchema,
  triggerWorkflowResponseSchema,
  workflowRunQuerySchema,
  workflowRunSchema,
  workflowRunsResponseSchema,
} from '@ehim/contracts'
import { requireAuth } from '../../platform/auth.ts'
import type { AuthenticatedRequest } from '../../platform/auth.ts'
import {
  getWorkflowRun,
  listWorkflowRuns,
  triggerWorkflowRun,
} from './workflows.service.ts'

export const workflowsRouter = Router()

function validationError(response: Response, message: string) {
  response.status(400).json({ error: { code: 'VALIDATION_ERROR', message } })
}

function authenticationRequired(response: Response) {
  response.status(401).json({ error: { code: 'AUTHENTICATION_REQUIRED', message: 'Authentication is required' } })
}

function forbidden(response: Response) {
  response.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' } })
}

function workflowError(response: Response, reason: string) {
  switch (reason) {
    case 'FORBIDDEN':
      forbidden(response)
      return
    case 'NOT_FOUND':
      response.status(404).json({ error: { code: 'NOT_FOUND', message: 'Claim not found' } })
      return
    case 'UNKNOWN_WORKFLOW':
      response.status(404).json({ error: { code: 'NOT_FOUND', message: 'Workflow not found' } })
      return
    default:
      response.status(500).json({
        error: { code: 'INTERNAL_ERROR', message: 'Workflow execution failed' },
      })
  }
}

workflowsRouter.get('/runs', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const parsed = workflowRunQuerySchema.safeParse(request.query)
  if (!parsed.success) {
    validationError(response, 'Invalid workflow run query')
    return
  }

  const runs = await listWorkflowRuns(request.principal, parsed.data)
  if (!runs) {
    forbidden(response)
    return
  }

  response.status(200).json(workflowRunsResponseSchema.parse({ runs }))
})

workflowsRouter.get('/runs/:runId', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const { runId } = request.params as { runId: string }
  const run = await getWorkflowRun(request.principal, runId)
  if (!run) {
    response.status(404).json({ error: { code: 'NOT_FOUND', message: 'Workflow run not found' } })
    return
  }

  response.status(200).json(workflowRunSchema.parse(run))
})

workflowsRouter.post('/runs', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const parsed = triggerWorkflowRequestSchema.safeParse(request.body)
  if (!parsed.success) {
    validationError(response, 'Invalid workflow trigger request')
    return
  }

  const authorization = request.headers.authorization
  const accessToken = authorization?.startsWith('Bearer ') ? authorization.slice(7) : ''

  const result = await triggerWorkflowRun(request.principal, accessToken, parsed.data)
  if (!result.ok) {
    workflowError(response, result.reason)
    return
  }

  response.status(200).json(triggerWorkflowResponseSchema.parse({ run: result.run }))
})
