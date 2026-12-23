import { Router } from 'express'
import {
  adminCreateUserRequestSchema,
  adminRejectUserRequestSchema,
  adminUsersResponseSchema,
} from '@ehim/contracts'
import { authRepository, requireAuth, requireRole } from '../auth/index.ts'
import {
  approveUserAccount,
  listProvisionedUsers,
  provisionUser,
  rejectUserAccount,
} from '../auth/auth.service.ts'

export const adminRouter = Router()

adminRouter.get('/ping', requireAuth, requireRole('PLATFORM_ADMIN'), (_request, response) => {
  response.status(200).json({ status: 'ok' })
})

adminRouter.get('/users', requireAuth, requireRole('PLATFORM_ADMIN'), async (_request, response) => {
  const users = await listProvisionedUsers()
  response.status(200).json(adminUsersResponseSchema.parse({ users }))
})

adminRouter.post('/users', requireAuth, requireRole('PLATFORM_ADMIN'), async (request, response) => {
  const parsed = adminCreateUserRequestSchema.safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid user payload' } })
    return
  }

  const result = await provisionUser(parsed.data)

  if (result.kind === 'email_taken') {
    response.status(409).json({ error: { code: 'EMAIL_TAKEN', message: 'An account with this email already exists' } })
    return
  }

  response.status(201).json({
    user: {
      id: result.user.id,
      email: result.user.email,
      displayName: result.user.displayName,
      roles: result.user.roles,
      mfaEnabled: result.user.mfaEnabled,
      status: result.user.status,
      emailVerified: result.user.emailVerified,
    },
  })
})

function accountDecisionError(response: import('express').Response, result: string) {
  switch (result) {
    case 'not_found':
      response.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found' } })
      return
    case 'email_unverified':
      response.status(409).json({
        error: { code: 'EMAIL_NOT_VERIFIED', message: 'User must verify their email before approval' },
      })
      return
    default:
      response.status(409).json({
        error: { code: 'INVALID_ACCOUNT_STATE', message: 'Only pending accounts can be approved or rejected' },
      })
  }
}

adminRouter.post(
  '/users/:userId/approve',
  requireAuth,
  requireRole('PLATFORM_ADMIN'),
  async (request, response) => {
    const { userId } = request.params as { userId: string }
    const result = await approveUserAccount(userId)

    if (result !== 'approved') {
      accountDecisionError(response, result)
      return
    }

    response.status(200).json({ status: 'ACTIVE' })
  },
)

adminRouter.post(
  '/users/:userId/reject',
  requireAuth,
  requireRole('PLATFORM_ADMIN'),
  async (request, response) => {
    const parsed = adminRejectUserRequestSchema.safeParse(request.body ?? {})
    if (!parsed.success) {
      response.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid rejection request' } })
      return
    }

    const { userId } = request.params as { userId: string }
    const result = await rejectUserAccount(userId, parsed.data.reason)

    if (result !== 'rejected') {
      accountDecisionError(response, result)
      return
    }

    response.status(200).json({ status: 'REJECTED' })
  },
)

adminRouter.get(
  '/audit-events',
  requireAuth,
  requireRole('PLATFORM_ADMIN'),
  async (_request, response) => {
    response.status(200).json({ events: await authRepository.listAuditEvents() })
  },
)
