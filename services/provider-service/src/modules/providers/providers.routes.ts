import { Router, type Response } from 'express'
import {
  createProviderRequestSchema,
  providerQuerySchema,
  providerSchema,
  providersResponseSchema,
  updateProviderRequestSchema,
} from '@ehim/contracts'
import { requireAuth, requireRole } from '../../platform/auth.ts'
import type { AuthenticatedRequest } from '../../platform/auth.ts'
import {
  createProviderForPrincipal,
  getMyProviderOrganization,
  getProvider,
  listProviders,
  updateProviderForPrincipal,
} from './providers.service.ts'

export const providersRouter = Router()

const browseRoles = ['POLICYHOLDER', 'PROVIDER_STAFF', 'AGENT', 'UNDERWRITER', 'CLAIMS_ANALYST', 'PLATFORM_ADMIN'] as const
const manageRoles = ['PROVIDER_STAFF', 'PLATFORM_ADMIN'] as const

function validationError(response: Response, message: string) {
  response.status(400).json({ error: { code: 'VALIDATION_ERROR', message } })
}

function authenticationRequired(response: Response) {
  response.status(401).json({ error: { code: 'AUTHENTICATION_REQUIRED', message: 'Authentication is required' } })
}

function notFound(response: Response, message: string) {
  response.status(404).json({ error: { code: 'NOT_FOUND', message } })
}

providersRouter.get('/', requireAuth, requireRole(...browseRoles), async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const parsed = providerQuerySchema.safeParse(request.query)
  if (!parsed.success) {
    validationError(response, 'Invalid provider query')
    return
  }

  const providers = await listProviders(request.principal, {
    query: parsed.data.q,
    status: parsed.data.status,
    limit: parsed.data.limit,
  })

  response.status(200).json(providersResponseSchema.parse({ providers }))
})

providersRouter.get('/me', requireAuth, requireRole(...manageRoles), async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const provider = await getMyProviderOrganization(request.principal)
  if (!provider) {
    notFound(response, 'Provider organization not found')
    return
  }

  response.status(200).json(providerSchema.parse(provider))
})

providersRouter.get('/:providerId', requireAuth, requireRole(...browseRoles), async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const { providerId } = request.params as { providerId: string }
  const provider = await getProvider(request.principal, providerId)
  if (!provider) {
    notFound(response, 'Provider not found')
    return
  }

  response.status(200).json(providerSchema.parse(provider))
})

providersRouter.post('/', requireAuth, requireRole(...manageRoles), async (request: AuthenticatedRequest, response) => {
  const parsed = createProviderRequestSchema.safeParse(request.body)
  if (!parsed.success) {
    validationError(response, 'Invalid provider request')
    return
  }

  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const result = await createProviderForPrincipal(request.principal, {
    name: parsed.data.name,
    type: parsed.data.type,
    contactEmail: parsed.data.contactEmail ?? null,
    contactPhone: parsed.data.contactPhone ?? null,
    address: parsed.data.address ?? null,
  })

  if (!result.ok) {
    response.status(409).json({
      error: { code: 'PROVIDER_ALREADY_EXISTS', message: 'A provider organization already exists for this account' },
    })
    return
  }

  response.status(201).json(providerSchema.parse(result.provider))
})

providersRouter.patch(
  '/:providerId',
  requireAuth,
  requireRole(...manageRoles),
  async (request: AuthenticatedRequest, response) => {
    const parsed = updateProviderRequestSchema.safeParse(request.body)
    if (!parsed.success) {
      validationError(response, 'Invalid provider update')
      return
    }

    if (!request.principal) {
      authenticationRequired(response)
      return
    }

    const { providerId } = request.params as { providerId: string }
    const { contactEmail, contactPhone, address, ...rest } = parsed.data
    const result = await updateProviderForPrincipal(request.principal, providerId, {
      ...rest,
      ...(contactEmail === undefined ? {} : { contactEmail: contactEmail ?? null }),
      ...(contactPhone === undefined ? {} : { contactPhone: contactPhone ?? null }),
      ...(address === undefined ? {} : { address: address ?? null }),
    })

    if (!result.ok) {
      if (result.reason === 'FORBIDDEN_STATUS_CHANGE') {
        response.status(403).json({
          error: { code: 'FORBIDDEN', message: 'Only platform admins can change provider status' },
        })
        return
      }
      notFound(response, 'Provider not found')
      return
    }

    response.status(200).json(providerSchema.parse(result.provider))
  },
)

