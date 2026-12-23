import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import type { PaymentProviderName } from '@ehim/contracts'
import { env } from '../../config/env.ts'

type CreateProviderOrderInput = {
  paymentId: string
  reference: string
  amountPaise: number
  currency: 'INR'
  description: string
}

type ProviderOrder = {
  providerOrderId: string
  providerPaymentId?: string | null
  checkoutUrl: string | null
  clientSecret?: string | null
}

type ProviderWebhookEvent = {
  providerOrderId: string
  providerPaymentId: string | null
  outcome: 'SUCCEEDED' | 'FAILED'
  amountPaise: number | null
  failureReason: string | null
}

export class ProviderConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProviderConfigError'
  }
}

export class ProviderRequestError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ProviderRequestError'
    this.status = status
  }
}

export class InvalidWebhookSignatureError extends Error {
  constructor() {
    super('Webhook signature verification failed')
    this.name = 'InvalidWebhookSignatureError'
  }
}

type ProviderRefundTarget = {
  providerOrderId: string | null
  providerPaymentId: string | null
}

type ProviderCheckoutConfig = {
  publicKey: string | null
  mode: 'sandbox' | 'production' | null
}

type ProviderCheckoutVerification = {
  orderId: string
  paymentId: string
  signature: string
}

export interface PaymentProvider {
  readonly name: PaymentProviderName
  createOrder(input: CreateProviderOrderInput): Promise<ProviderOrder>
  checkoutConfig(): ProviderCheckoutConfig
  /**
   * Optional checkout-callback verification (browser handler response).
   * Returns the resolved webhook-style event, or null while the provider
   * is still processing the payment.
   */
  verifyCheckout?(
    target: { providerOrderId: string; amountPaise: number },
    payload: ProviderCheckoutVerification,
  ): Promise<ProviderWebhookEvent | null>
  parseWebhook(
    rawBody: Buffer,
    headers: Record<string, string | string[] | undefined>,
  ): ProviderWebhookEvent[]
  refund(target: ProviderRefundTarget, amountPaise: number): Promise<{ refundId: string }>
}

function requireEnv(name: keyof typeof env, provider: string): string {
  const value = env[name]
  if (typeof value !== 'string' || value.length === 0) {
    throw new ProviderConfigError(
      `${String(name)} is required when PAYMENT_PROVIDER=${provider}`,
    )
  }
  return value
}

async function postJson(
  url: string,
  init: { headers: Record<string, string>; body: unknown },
): Promise<Record<string, unknown>> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...init.headers },
    body: JSON.stringify(init.body),
    signal: AbortSignal.timeout(env.PAYMENT_PROVIDER_TIMEOUT_MS),
  })
  const text = await response.text()
  let parsed: unknown = null
  try {
    parsed = text ? JSON.parse(text) : null
  } catch {
    parsed = null
  }
  if (!response.ok) {
    const message =
      typeof parsed === 'object' && parsed !== null && 'message' in parsed
        ? String((parsed as { message?: unknown }).message)
        : `Provider request failed with status ${response.status}`
    throw new ProviderRequestError(response.status, message)
  }
  return (parsed ?? {}) as Record<string, unknown>
}

function hmacHex(secret: string, data: Buffer | string) {
  return createHmac('sha256', secret).update(data).digest('hex')
}

function safeEqualHex(expectedHex: string, actual: string) {
  const expected = Buffer.from(expectedHex, 'utf8')
  const received = Buffer.from(actual, 'utf8')
  return expected.length === received.length && timingSafeEqual(expected, received)
}

function headerValue(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string | undefined {
  const value = headers[name]
  return Array.isArray(value) ? value[0] : value
}

// --- mock provider: deterministic dev adapter, resolved via the API ---

class MockPaymentProvider implements PaymentProvider {
  readonly name = 'mock' as const

  async createOrder(): Promise<ProviderOrder> {
    return {
      providerOrderId: `mock_order_${randomUUID()}`,
      providerPaymentId: null,
      checkoutUrl: null,
      clientSecret: null,
    }
  }

  checkoutConfig(): ProviderCheckoutConfig {
    return { publicKey: null, mode: null }
  }

  parseWebhook(): ProviderWebhookEvent[] {
    return []
  }

  async refund(): Promise<{ refundId: string }> {
    return { refundId: `mock_refund_${randomUUID()}` }
  }
}

// --- Razorpay ---

class RazorpayPaymentProvider implements PaymentProvider {
  readonly name = 'razorpay' as const
  private readonly keyId: string
  private readonly keySecret: string
  private readonly webhookSecret: string

  constructor() {
    this.keyId = requireEnv('RAZORPAY_KEY_ID', this.name)
    this.keySecret = requireEnv('RAZORPAY_KEY_SECRET', this.name)
    this.webhookSecret = requireEnv('RAZORPAY_WEBHOOK_SECRET', this.name)
  }

  private authHeader() {
    return `Basic ${Buffer.from(`${this.keyId}:${this.keySecret}`).toString('base64')}`
  }

  async createOrder(input: CreateProviderOrderInput): Promise<ProviderOrder> {
    const body = await postJson('https://api.razorpay.com/v1/orders', {
      headers: { authorization: this.authHeader() },
      body: {
        amount: input.amountPaise,
        currency: input.currency,
        receipt: input.reference.slice(0, 40),
        notes: { paymentId: input.paymentId },
      },
    })
    if (typeof body.id !== 'string' || body.id.length === 0) {
      throw new ProviderRequestError(502, 'Razorpay order response missing id')
    }
    return { providerOrderId: body.id, checkoutUrl: null, clientSecret: null }
  }

  checkoutConfig(): ProviderCheckoutConfig {
    return { publicKey: this.keyId, mode: null }
  }

  async verifyCheckout(
    target: { providerOrderId: string; amountPaise: number },
    payload: ProviderCheckoutVerification,
  ): Promise<ProviderWebhookEvent | null> {
    const expected = hmacHex(
      this.keySecret,
      `${payload.orderId}|${payload.paymentId}`,
    )
    if (!safeEqualHex(expected, payload.signature)) {
      throw new InvalidWebhookSignatureError()
    }
    const response = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(payload.paymentId)}`,
      {
        headers: { authorization: this.authHeader() },
        signal: AbortSignal.timeout(env.PAYMENT_PROVIDER_TIMEOUT_MS),
      },
    )
    const entity = (await response.json().catch(() => ({}))) as Record<string, unknown>
    if (!response.ok) {
      const message =
        typeof entity.error === 'object' && entity.error !== null && 'description' in entity.error
          ? String((entity.error as { description?: unknown }).description)
          : `Razorpay request failed with status ${response.status}`
      throw new ProviderRequestError(response.status, message)
    }
    if (
      entity.order_id !== target.providerOrderId ||
      entity.amount !== target.amountPaise
    ) {
      throw new ProviderRequestError(422, 'Checkout payload does not match the payment')
    }
    if (entity.status === 'captured') {
      return {
        providerOrderId: target.providerOrderId,
        providerPaymentId: payload.paymentId,
        outcome: 'SUCCEEDED',
        amountPaise: target.amountPaise,
        failureReason: null,
      }
    }
    if (entity.status === 'failed') {
      return {
        providerOrderId: target.providerOrderId,
        providerPaymentId: payload.paymentId,
        outcome: 'FAILED',
        amountPaise: target.amountPaise,
        failureReason:
          typeof entity.error_description === 'string'
            ? entity.error_description.slice(0, 500)
            : 'Payment failed at provider',
      }
    }
    return null
  }

  parseWebhook(
    rawBody: Buffer,
    headers: Record<string, string | string[] | undefined>,
  ): ProviderWebhookEvent[] {
    const signature = headerValue(headers, 'x-razorpay-signature')
    if (!signature || !safeEqualHex(hmacHex(this.webhookSecret, rawBody), signature)) {
      throw new InvalidWebhookSignatureError()
    }
    const event = JSON.parse(rawBody.toString('utf8')) as {
      event?: string
      payload?: { payment?: { entity?: Record<string, unknown> } }
    }
    const entity = event.payload?.payment?.entity
    if (!entity || typeof entity.order_id !== 'string') return []
    const providerPaymentId = typeof entity.id === 'string' ? entity.id : null
    const amountPaise = typeof entity.amount === 'number' ? entity.amount : null
    if (event.event === 'payment.captured') {
      return [{
        providerOrderId: entity.order_id,
        providerPaymentId,
        outcome: 'SUCCEEDED',
        amountPaise,
        failureReason: null,
      }]
    }
    if (event.event === 'payment.failed') {
      return [{
        providerOrderId: entity.order_id,
        providerPaymentId,
        outcome: 'FAILED',
        amountPaise,
        failureReason:
          typeof entity.error_description === 'string'
            ? entity.error_description.slice(0, 500)
            : 'Payment failed at provider',
      }]
    }
    return []
  }

  async refund(target: ProviderRefundTarget, amountPaise: number) {
    const paymentId = target.providerPaymentId
    if (!paymentId) throw new ProviderRequestError(422, 'Payment has no provider payment id')
    const body = await postJson(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}/refund`,
      { headers: { authorization: this.authHeader() }, body: { amount: amountPaise } },
    )
    return { refundId: typeof body.id === 'string' ? body.id : `rzp_refund_${randomUUID()}` }
  }
}

export function createPaymentProvider(
  name: PaymentProviderName = env.PAYMENT_PROVIDER,
): PaymentProvider {
  switch (name) {
    case 'mock':
      return new MockPaymentProvider()
    case 'razorpay':
      return new RazorpayPaymentProvider()
    default:
      throw new ProviderConfigError(`Unknown payment provider "${String(name)}"`)
  }
}
