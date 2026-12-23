import { Router, type Response } from 'express'
import {
  agentQuerySchema,
  agentSchema,
  agentsResponseSchema,
  assignAgentMemberRequestSchema,
  createAgentRequestSchema,
  myAgentAssignmentResponseSchema,
  updateAgentRequestSchema,
  updateAgentStatusRequestSchema,
} from '@ehim/contracts'
import { requireAuth } from '../../platform/auth.ts'
import type { AuthenticatedRequest } from '../../platform/auth.ts'
import { DownstreamError } from './agents.downstream.ts'
import {
  assignAgentMember,
  createAgent,
  getAgent,
  getMyAssignment,
  getOwnAgent,
  listAgents,
  unassignAgentMember,
  updateAgent,
  updateAgentStatus,
} from './agents.service.ts'

export const agentsRouter = Router()

const IDEMPOTENCY_KEY_PATTERN = /^[\w\-.:]{8,128}$/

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
 * Handles agent-related errors and sends appropriate HTTP responses.
 * @param response - The Express response object.
 * @param reason - The reason for the error.
 */
function agentError(response: Response, reason: string) {
  switch (reason) {
    case 'FORBIDDEN':
      response.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' } })
      return
    case 'NOT_FOUND':
    case 'PARENT_NOT_FOUND':
      notFound(response, 'Referenced resource not found')
      return
    case 'DUPLICATE_USER':
      response.status(409).json({
        error: { code: 'DUPLICATE_USER', message: 'An agent is already linked to this user' },
      })
      return
    case 'DUPLICATE_AGENT':
      response.status(409).json({
        error: { code: 'DUPLICATE_AGENT', message: 'Agent already exists for this request' },
      })
      return
    case 'INVALID_TRANSITION':
      response.status(409).json({
        error: { code: 'INVALID_TRANSITION', message: 'The requested status transition is not allowed' },
      })
      return
    case 'INVALID_PARENT':
      response.status(422).json({
        error: { code: 'INVALID_PARENT', message: 'An agent cannot be its own parent' },
      })
      return
    case 'AGENCY_MISMATCH':
      response.status(422).json({
        error: { code: 'AGENCY_MISMATCH', message: 'Parent agent belongs to a different agency' },
      })
      return
    case 'LICENSE_EXPIRED':
      response.status(409).json({
        error: { code: 'LICENSE_EXPIRED', message: 'The agent license has expired — renew it before proceeding' },
      })
      return
    case 'AGENT_TERMINATED':
      response.status(409).json({
        error: { code: 'AGENT_TERMINATED', message: 'A terminated agent cannot take new assignments' },
      })
      return
    case 'MEMBER_ALREADY_ASSIGNED':
      response.status(409).json({
        error: { code: 'MEMBER_ALREADY_ASSIGNED', message: 'The member is already assigned to another agent' },
      })
      return
    case 'MEMBER_NOT_ASSIGNED':
      response.status(404).json({
        error: { code: 'MEMBER_NOT_ASSIGNED', message: 'The member is not assigned to this agent' },
      })
      return
    default:
      response.status(500).json({
        error: { code: 'INTERNAL_ERROR', message: 'Unexpected agent error' },
      })
  }
}

/**
 * POST /agents - Create a new agent.
 * Requires authentication and a valid Idempotency-Key header.
 */
agentsRouter.post('/', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const idempotencyKey = request.headers['idempotency-key']
  if (typeof idempotencyKey !== 'string' || !IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)) {
    validationError(response, 'A valid Idempotency-Key header (8-128 chars) is required')
    return
  }

  const parsed = createAgentRequestSchema.safeParse(request.body)
  if (!parsed.success) {
    validationError(response, 'Invalid agent request')
    return
  }

  const result = await createAgent(request.principal, idempotencyKey, parsed.data)
  if (!result.ok) {
    agentError(response, result.reason)
    return
  }

  response
    .status(result.replayed ? 200 : 201)
    .json(agentSchema.parse(result.agent))
})

/**
 * GET /agents/me - Retrieve the authenticated agent's profile.
 * Requires authentication.
 */
agentsRouter.get('/me', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const agent = await getOwnAgent(request.principal)
  if (!agent) {
    notFound(response, 'No agent profile is linked to this account')
    return
  }

  response.status(200).json(agentSchema.parse(agent))
})

function bearerToken(request: AuthenticatedRequest) {
  const header = request.headers.authorization
  return header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : ''
}

/**
 * GET /agents/assignments/me - Resolve the caller's agent assignment.
 * Policyholders get the agent assigned to their member profile; agents get
 * their own agent profile. Returns null fields when nothing is assigned.
 */
agentsRouter.get('/assignments/me', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  try {
    const assignment = await getMyAssignment(request.principal, bearerToken(request))
    response.status(200).json(myAgentAssignmentResponseSchema.parse(assignment))
  } catch (error) {
    if (error instanceof DownstreamError) {
      response.status(502).json({
        error: { code: 'DOWNSTREAM_UNAVAILABLE', message: 'A required service is unavailable' },
      })
      return
    }
    throw error
  }
})

/**
 * GET /agents - List agents based on query parameters.
 * Requires authentication.
 */
agentsRouter.get('/', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const parsed = agentQuerySchema.safeParse(request.query)
  if (!parsed.success) {
    validationError(response, 'Invalid agent query')
    return
  }

  const agents = await listAgents(request.principal, parsed.data)
  if (!agents) {
    response.status(403).json({
      error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' },
    })
    return
  }

  response.status(200).json(agentsResponseSchema.parse({ agents }))
})

/**
 * GET /agents/:agentId - Retrieve a specific agent by ID.
 * Requires authentication.
 */
agentsRouter.get('/:agentId', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const { agentId } = request.params as { agentId: string }
  const agent = await getAgent(request.principal, agentId)
  if (agent === 'FORBIDDEN') {
    response.status(403).json({
      error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' },
    })
    return
  }
  if (!agent) {
    notFound(response, 'Agent not found')
    return
  }

  response.status(200).json(agentSchema.parse(agent))
})

/**
 * PATCH /agents/:agentId - Update a specific agent by ID.
 * Requires authentication.
 */
agentsRouter.patch('/:agentId', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const parsed = updateAgentRequestSchema.safeParse(request.body)
  if (!parsed.success) {
    validationError(response, 'Invalid agent update')
    return
  }

  const { agentId } = request.params as { agentId: string }
  const result = await updateAgent(request.principal, agentId, parsed.data)
  if (!result.ok) {
    agentError(response, result.reason)
    return
  }

  response.status(200).json(agentSchema.parse(result.agent))
})

/** * POST /agents/:agentId/status - Update the status of a specific agent by ID.
 * Requires authentication.
 */
agentsRouter.post(
  '/:agentId/status',
  requireAuth,
  async (request: AuthenticatedRequest, response) => {
    if (!request.principal) {
      authenticationRequired(response)
      return
    }

    const parsed = updateAgentStatusRequestSchema.safeParse(request.body)
    if (!parsed.success) {
      validationError(response, 'Invalid agent status update')
      return
    }

    const { agentId } = request.params as { agentId: string }
    const result = await updateAgentStatus(request.principal, agentId, parsed.data)
    if (!result.ok) {
      agentError(response, result.reason)
      return
    }

    response.status(200).json(agentSchema.parse(result.agent))
  },
)

/** * POST /agents/:agentId/assignments - Assign a member to a specific agent by ID.
 * Requires authentication.
 */
agentsRouter.post(
  '/:agentId/assignments',
  requireAuth,
  async (request: AuthenticatedRequest, response) => {
    if (!request.principal) {
      authenticationRequired(response)
      return
    }

    const parsed = assignAgentMemberRequestSchema.safeParse(request.body)
    if (!parsed.success) {
      validationError(response, 'Invalid member assignment')
      return
    }

    const { agentId } = request.params as { agentId: string }
    const result = await assignAgentMember(
      request.principal,
      agentId,
      parsed.data.memberId,
    )
    if (!result.ok) {
      agentError(response, result.reason)
      return
    }

    response.status(200).json(agentSchema.parse(result.agent))
  },
)

/** * DELETE /agents/:agentId/assignments/:memberId - Unassign a member from a specific agent by ID.
 * Requires authentication.
 */
agentsRouter.delete(
  '/:agentId/assignments/:memberId',
  requireAuth,
  async (request: AuthenticatedRequest, response) => {
    if (!request.principal) {
      authenticationRequired(response)
      return
    }

    const { agentId, memberId } = request.params as { agentId: string; memberId: string }
    const result = await unassignAgentMember(request.principal, agentId, memberId)
    if (!result.ok) {
      agentError(response, result.reason)
      return
    }

    response.status(200).json(agentSchema.parse(result.agent))
  },
)
