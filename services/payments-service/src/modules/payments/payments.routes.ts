import { Router, type Response } from 'express'
import {
  createPaymentRequestSchema,
  paymentCheckoutVerificationSchema,
  paymentMockResolutionRequestSchema,
  paymentsQuerySchema,
} from '@ehim/contracts'
import { requireAuth, type AuthenticatedRequest } from '../../platform/auth.ts'
import {
  applyProviderWebhook,
  cancelPayment,
  createPayment,
  getPayment,
  getProviderCheckoutConfig,
  listPayments,
  refundPayment,
  resolveMockPayment,
  verifyCheckout,
} from './payments.service.ts'

export const paymentsRouter = Router()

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

function bearerToken(request: AuthenticatedRequest) {
  const header = request.headers.authorization
  return header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : ''
}

type RawBodyRequest = AuthenticatedRequest & { rawBody?: Buffer }

paymentsRouter.post('/webhooks/:provider', async (request: RawBodyRequest, response) => {
  const { provider } = request.params as { provider: string }
  const rawBody = request.rawBody ?? Buffer.alloc(0)
  const result = await applyProviderWebhook(
    provider,
    rawBody,
    request.headers,
  )
  if (!result.ok) {
    const status =
      result.reason === 'INVALID_SIGNATURE' ? 401
      : result.reason === 'UNKNOWN_PROVIDER' ? 404
      : 400
    response.status(status).json({
      error: { code: result.reason, message: 'Webhook rejected' },
    })
    return
  }
  response.status(200).json({ received: result.received, applied: result.applied })
})

paymentsRouter.post('/', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const idempotencyKey = request.headers['idempotency-key']
  if (typeof idempotencyKey !== 'string' || !IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)) {
    validationError(response, 'A valid Idempotency-Key header (8-128 chars) is required')
    return
  }

  const parsed = createPaymentRequestSchema.safeParse(request.body)
  if (!parsed.success) {
    validationError(response, 'Invalid payment request')
    return
  }

  const result = await createPayment(
    request.principal,
    bearerToken(request),
    idempotencyKey,
    parsed.data,
  )

  if (!result.ok) {
    switch (result.reason) {
      case 'FORBIDDEN':
        response.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' } })
        return
      case 'COVERAGE_NOT_FOUND':
        notFound(response, 'Coverage not found')
        return
      case 'COVERAGE_NOT_PAYABLE':
        response.status(409).json({ error: { code: 'COVERAGE_NOT_PAYABLE', message: 'Coverage is not in a payable status' } })
        return
      case 'OPEN_PAYMENT_EXISTS':
        response.status(409).json({ error: { code: 'OPEN_PAYMENT_EXISTS', message: 'An open payment already exists for this coverage' } })
        return
      case 'PROVIDER_ERROR':
      case 'DOWNSTREAM_ERROR':
        response.status(502).json({ error: { code: result.reason, message: 'Upstream service unavailable' } })
        return
    }
  }

  response.status(result.replayed ? 200 : 201).json(result.payment)
})

paymentsRouter.get('/', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const parsed = paymentsQuerySchema.safeParse(request.query)
  if (!parsed.success) {
    validationError(response, 'Invalid query parameters')
    return
  }

  const payments = await listPayments(request.principal, parsed.data)
  response.status(200).json({ payments })
})

paymentsRouter.get('/config', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }
  response.status(200).json(getProviderCheckoutConfig())
})

paymentsRouter.get('/:id', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const { id } = request.params as { id: string }
  const result = await getPayment(request.principal, id)
  if (result === undefined) {
    notFound(response, 'Payment not found')
    return
  }
  if (result === 'FORBIDDEN') {
    response.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' } })
    return
  }
  response.status(200).json(result)
})

paymentsRouter.post('/:id/cancel', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const { id } = request.params as { id: string }
  const result = await cancelPayment(request.principal, id)
  if (!result.ok) {
    if (result.reason === 'NOT_FOUND') {
      notFound(response, 'Payment not found')
      return
    }
    if (result.reason === 'FORBIDDEN') {
      response.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' } })
      return
    }
    response.status(409).json({ error: { code: 'INVALID_TRANSITION', message: 'Payment cannot be cancelled in its current status' } })
    return
  }
  response.status(200).json(result.payment)
})

paymentsRouter.post('/:id/refund', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const { id } = request.params as { id: string }
  const result = await refundPayment(request.principal, id)
  if (!result.ok) {
    if (result.reason === 'NOT_FOUND') {
      notFound(response, 'Payment not found')
      return
    }
    if (result.reason === 'FORBIDDEN') {
      response.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' } })
      return
    }
    if (result.reason === 'PROVIDER_ERROR') {
      response.status(502).json({ error: { code: 'PROVIDER_ERROR', message: 'Payment provider request failed' } })
      return
    }
    response.status(409).json({ error: { code: 'INVALID_TRANSITION', message: 'Payment cannot be refunded in its current status' } })
    return
  }
  response.status(200).json(result.payment)
})

paymentsRouter.post('/:id/verify', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const parsed = paymentCheckoutVerificationSchema.safeParse(request.body)
  if (!parsed.success) {
    validationError(response, 'Invalid checkout verification payload')
    return
  }

  const { id } = request.params as { id: string }
  const result = await verifyCheckout(request.principal, id, parsed.data)
  if (!result.ok) {
    switch (result.reason) {
      case 'NOT_FOUND':
        notFound(response, 'Payment not found')
        return
      case 'FORBIDDEN':
        response.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' } })
        return
      case 'INVALID_SIGNATURE':
        response.status(401).json({ error: { code: 'INVALID_SIGNATURE', message: 'Checkout signature verification failed' } })
        return
      case 'PROVIDER_ERROR':
        response.status(502).json({ error: { code: 'PROVIDER_ERROR', message: 'Payment provider request failed' } })
        return
      default:
        response.status(409).json({ error: { code: result.reason, message: 'Payment cannot be verified in its current state' } })
        return
    }
  }
  response.status(200).json(result.payment)
})

paymentsRouter.post('/:id/resolve-mock', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const parsed = paymentMockResolutionRequestSchema.safeParse(request.body)
  if (!parsed.success) {
    validationError(response, 'Invalid mock resolution request')
    return
  }

  const { id } = request.params as { id: string }
  const result = await resolveMockPayment(
    request.principal,
    id,
    parsed.data.outcome,
    parsed.data.failureReason,
  )
  if (!result.ok) {
    if (result.reason === 'NOT_FOUND') {
      notFound(response, 'Payment not found')
      return
    }
    if (result.reason === 'FORBIDDEN') {
      response.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' } })
      return
    }
    if (result.reason === 'MOCK_PROVIDER_DISABLED') {
      response.status(409).json({ error: { code: 'MOCK_PROVIDER_DISABLED', message: 'Mock provider is not enabled' } })
      return
    }
    response.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid request' } })
    return
  }
  response.status(200).json(result.payment)
})
