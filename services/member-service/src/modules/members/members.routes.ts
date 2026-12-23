import { Router, type Response } from 'express'
import {
  createDependentRequestSchema,
  dependentSchema,
  dependentsResponseSchema,
  memberDirectoryResponseSchema,
  memberProfileSchema,
  updateDependentRequestSchema,
  updateMemberProfileRequestSchema,
} from '@ehim/contracts'
import { requireAuth, requireRole } from '../../platform/auth.ts'
import type { AuthenticatedRequest } from '../../platform/auth.ts'
import {
  addMyDependent,
  getMemberProfileById,
  getMyProfile,
  listMemberDependents,
  listMyDependents,
  lookupMembers,
  removeMyDependent,
  searchMembers,
  toDependentResponse,
  toMemberProfileResponse,
  updateMyDependent,
  updateMyProfile,
} from './members.service.ts'

export const membersRouter = Router()

const memberRoles = ['POLICYHOLDER'] as const
const directoryRoles = [
  'PLATFORM_ADMIN',
  'CLAIMS_ANALYST',
  'UNDERWRITER',
  'AGENT',
  'PROVIDER_STAFF',
] as const
const MAX_LOOKUP_IDS = 50

function validationError(response: Response, message: string) {
  response.status(400).json({ error: { code: 'VALIDATION_ERROR', message } })
}

function authenticationRequired(response: Response) {
  response.status(401).json({ error: { code: 'AUTHENTICATION_REQUIRED', message: 'Authentication is required' } })
}

function notFound(response: Response, message: string) {
  response.status(404).json({ error: { code: 'NOT_FOUND', message } })
}

membersRouter.get('/lookup', requireAuth, requireRole(...directoryRoles), async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const raw = request.query.ids
  const ids = [
    ...new Set(
      (typeof raw === 'string' ? raw.split(',') : [])
        .map((id) => id.trim())
        .filter((id) => id.length > 0 && id.length <= 100),
    ),
  ].slice(0, MAX_LOOKUP_IDS)

  const members = await lookupMembers(ids)
  response.status(200).json(memberDirectoryResponseSchema.parse({ members }))
})

membersRouter.get('/search', requireAuth, requireRole(...directoryRoles), async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const q = typeof request.query.q === 'string' ? request.query.q.trim() : ''
  if (q.length < 2 || q.length > 100) {
    validationError(response, 'q must be 2-100 characters')
    return
  }

  const members = await searchMembers(q, 20)
  response.status(200).json(memberDirectoryResponseSchema.parse({ members }))
})

membersRouter.get('/me', requireAuth, requireRole(...memberRoles), async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const member = await getMyProfile(request.principal)
  response.status(200).json(memberProfileSchema.parse(toMemberProfileResponse(member)))
})

membersRouter.patch('/me', requireAuth, requireRole(...memberRoles), async (request: AuthenticatedRequest, response) => {
  const parsed = updateMemberProfileRequestSchema.safeParse(request.body)
  if (!parsed.success) {
    validationError(response, 'Invalid member profile update')
    return
  }

  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const member = await updateMyProfile(request.principal, parsed.data)
  response.status(200).json(memberProfileSchema.parse(toMemberProfileResponse(member)))
})

membersRouter.get('/me/dependents', requireAuth, requireRole(...memberRoles), async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const dependents = await listMyDependents(request.principal)
  response.status(200).json(dependentsResponseSchema.parse({
    dependents: dependents.map(toDependentResponse),
  }))
})

membersRouter.post('/me/dependents', requireAuth, requireRole(...memberRoles), async (request: AuthenticatedRequest, response) => {
  const parsed = createDependentRequestSchema.safeParse(request.body)
  if (!parsed.success) {
    validationError(response, 'Invalid dependent request')
    return
  }

  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const dependent = await addMyDependent(request.principal, {
    fullName: parsed.data.fullName,
    relationship: parsed.data.relationship,
    dateOfBirth: parsed.data.dateOfBirth,
    gender: parsed.data.gender,
    phone: parsed.data.phone ?? null,
  })

  response.status(201).json(dependentSchema.parse(toDependentResponse(dependent)))
})

membersRouter.patch(
  '/me/dependents/:dependentId',
  requireAuth,
  requireRole(...memberRoles),
  async (request: AuthenticatedRequest, response) => {
    const parsed = updateDependentRequestSchema.safeParse(request.body)
    if (!parsed.success) {
      validationError(response, 'Invalid dependent update')
      return
    }

    if (!request.principal) {
      authenticationRequired(response)
      return
    }

    const { dependentId } = request.params as { dependentId: string }
    const { phone, ...rest } = parsed.data
    const dependent = await updateMyDependent(request.principal, dependentId, {
      ...rest,
      ...(phone === undefined ? {} : { phone: phone ?? null }),
    })

    if (!dependent) {
      notFound(response, 'Dependent not found')
      return
    }

    response.status(200).json(dependentSchema.parse(toDependentResponse(dependent)))
  },
)

membersRouter.get('/:memberId', requireAuth, requireRole(...directoryRoles), async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const { memberId } = request.params as { memberId: string }
  const member = await getMemberProfileById(memberId)
  if (!member) {
    notFound(response, 'Member profile not found')
    return
  }

  response.status(200).json(memberProfileSchema.parse(toMemberProfileResponse(member)))
})

membersRouter.get('/:memberId/dependents', requireAuth, requireRole(...directoryRoles), async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const { memberId } = request.params as { memberId: string }
  const member = await getMemberProfileById(memberId)
  if (!member) {
    notFound(response, 'Member profile not found')
    return
  }

  const dependents = await listMemberDependents(memberId)
  response.status(200).json(dependentsResponseSchema.parse({
    dependents: dependents.map(toDependentResponse),
  }))
})

membersRouter.delete(
  '/me/dependents/:dependentId',
  requireAuth,
  requireRole(...memberRoles),
  async (request: AuthenticatedRequest, response) => {
    if (!request.principal) {
      authenticationRequired(response)
      return
    }

    const { dependentId } = request.params as { dependentId: string }
    const removed = await removeMyDependent(request.principal, dependentId)

    if (!removed) {
      notFound(response, 'Dependent not found')
      return
    }

    response.status(204).send()
  },
)
