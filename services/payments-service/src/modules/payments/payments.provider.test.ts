import { createHmac } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PaymentProvider } from './payments.provider.ts'

const razorpayEnv = {
  RAZORPAY_KEY_ID: 'rzp_test_key_id',
  RAZORPAY_KEY_SECRET: 'rzp_test_key_secret',
  RAZORPAY_WEBHOOK_SECRET: 'rzp_test_webhook_secret',
} as const

function clearRazorpayEnv() {
  delete process.env.RAZORPAY_KEY_ID
  delete process.env.RAZORPAY_KEY_SECRET
  delete process.env.RAZORPAY_WEBHOOK_SECRET
}

// env.ts parses process.env at module load, so re-import the provider module
// after mutating the environment to exercise the configured Razorpay path.
// Note: vi.resetModules() gives the re-imported module fresh class identities,
// so assertions check error `name`/`status` instead of instanceof.
async function loadProvider(name?: string): Promise<PaymentProvider> {
  vi.resetModules()
  const mod = await import('./payments.provider.ts')
  return mod.createPaymentProvider(name as never)
}

async function rejection(promise: Promise<unknown>) {
  try {
    await promise
  } catch (error) {
    return error as Error & { status?: number }
  }
  throw new Error('Expected promise to reject')
}

function stubFetchJson(body: unknown, status = 200) {
  const fetchMock = vi.fn(async () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    }),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function webhookSignature(rawBody: Buffer | string, secret = razorpayEnv.RAZORPAY_WEBHOOK_SECRET) {
  return createHmac('sha256', secret).update(rawBody).digest('hex')
}

const orderInput = {
  paymentId: 'pay_test_1',
  reference: 'pay_test_1',
  amountPaise: 194700,
  currency: 'INR' as const,
  description: 'Premium cov_test',
}

afterEach(() => {
  vi.unstubAllGlobals()
  clearRazorpayEnv()
})

describe('createPaymentProvider', () => {
  it('returns the mock provider', async () => {
    clearRazorpayEnv()
    const provider = await loadProvider('mock')

    expect(provider.name).toBe('mock')
    const order = await provider.createOrder(orderInput)
    expect(order.providerOrderId).toMatch(/^mock_order_/)
    expect(order.checkoutUrl).toBeNull()
    expect(provider.checkoutConfig()).toEqual({ publicKey: null, mode: null })
    expect(provider.parseWebhook(Buffer.alloc(0), {})).toEqual([])
    await expect(
      provider.refund({ providerOrderId: null, providerPaymentId: null }, 100),
    ).resolves.toMatchObject({ refundId: expect.stringMatching(/^mock_refund_/) })
  })

  it('rejects razorpay when credentials are not configured', async () => {
    clearRazorpayEnv()
    const error = await rejection(loadProvider('razorpay'))
    expect(error.name).toBe('ProviderConfigError')
    expect(error.message).toContain('RAZORPAY_KEY_ID')
  })

  it('rejects unknown provider names', async () => {
    const error = await rejection(loadProvider('stripe'))
    expect(error.name).toBe('ProviderConfigError')
    expect(error.message).toContain('Unknown payment provider')
  })
})

describe('RazorpayPaymentProvider', () => {
  async function razorpayProvider() {
    Object.assign(process.env, razorpayEnv)
    return loadProvider('razorpay')
  }

  it('exposes the publishable key via checkout config', async () => {
    const provider = await razorpayProvider()
    expect(provider.checkoutConfig()).toEqual({
      publicKey: razorpayEnv.RAZORPAY_KEY_ID,
      mode: null,
    })
  })

  it('creates an order with basic auth and returns the provider order id', async () => {
    const provider = await razorpayProvider()
    const fetchMock = stubFetchJson({ id: 'order_ABC123' })

    const order = await provider.createOrder(orderInput)

    expect(order.providerOrderId).toBe('order_ABC123')
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.razorpay.com/v1/orders',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          authorization: `Basic ${Buffer.from(`${razorpayEnv.RAZORPAY_KEY_ID}:${razorpayEnv.RAZORPAY_KEY_SECRET}`).toString('base64')}`,
        }),
      }),
    )
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined
    const body = JSON.parse(String(init?.body))
    expect(body).toMatchObject({ amount: 194700, currency: 'INR', receipt: 'pay_test_1' })
  })

  it('surfaces provider errors and missing order ids', async () => {
    const provider = await razorpayProvider()

    stubFetchJson({ message: 'Authentication failed' }, 401)
    const authError = await rejection(provider.createOrder(orderInput))
    expect(authError.name).toBe('ProviderRequestError')
    expect(authError.status).toBe(401)
    expect(authError.message).toBe('Authentication failed')

    stubFetchJson({ unexpected: true })
    const badResponse = await rejection(provider.createOrder(orderInput))
    expect(badResponse.name).toBe('ProviderRequestError')
    expect(badResponse.status).toBe(502)
  })

  it('verifies checkout callbacks against the provider API', async () => {
    const provider = await razorpayProvider()
    const orderId = 'order_ABC123'
    const paymentId = 'pay_XYZ789'
    const signature = webhookSignature(`${orderId}|${paymentId}`, razorpayEnv.RAZORPAY_KEY_SECRET)
    const target = { providerOrderId: orderId, amountPaise: 194700 }
    const payload = { orderId, paymentId, signature }

    const badSignature = await rejection(
      provider.verifyCheckout!(target, { ...payload, signature: 'bad' }),
    )
    expect(badSignature.name).toBe('InvalidWebhookSignatureError')

    stubFetchJson({ order_id: orderId, amount: 194700, status: 'captured' })
    const captured = await provider.verifyCheckout!(target, payload)
    expect(captured).toMatchObject({
      outcome: 'SUCCEEDED',
      providerPaymentId: paymentId,
      amountPaise: 194700,
    })

    stubFetchJson({ order_id: orderId, amount: 194700, status: 'failed', error_description: 'Card declined' })
    const failed = await provider.verifyCheckout!(target, payload)
    expect(failed).toMatchObject({ outcome: 'FAILED', failureReason: 'Card declined' })

    stubFetchJson({ order_id: orderId, amount: 194700, status: 'authorized' })
    await expect(provider.verifyCheckout!(target, payload)).resolves.toBeNull()
  })

  it('rejects checkout payloads that do not match the payment', async () => {
    const provider = await razorpayProvider()
    const orderId = 'order_ABC123'
    const paymentId = 'pay_XYZ789'
    const signature = webhookSignature(`${orderId}|${paymentId}`, razorpayEnv.RAZORPAY_KEY_SECRET)
    const target = { providerOrderId: orderId, amountPaise: 194700 }
    const payload = { orderId, paymentId, signature }

    stubFetchJson({ order_id: 'order_OTHER', amount: 194700, status: 'captured' })
    const mismatch = await rejection(provider.verifyCheckout!(target, payload))
    expect(mismatch.name).toBe('ProviderRequestError')
    expect(mismatch.status).toBe(422)

    stubFetchJson({ error: { description: 'Payment not found' } }, 404)
    const upstream = await rejection(provider.verifyCheckout!(target, payload))
    expect(upstream.name).toBe('ProviderRequestError')
    expect(upstream.status).toBe(404)
    expect(upstream.message).toBe('Payment not found')
  })

  it('parses signed webhooks for captured, failed, and ignored events', async () => {
    const provider = await razorpayProvider()

    const capturedBody = Buffer.from(
      JSON.stringify({
        event: 'payment.captured',
        payload: { payment: { entity: { id: 'pay_1', order_id: 'order_1', amount: 194700 } } },
      }),
    )
    const failedBody = Buffer.from(
      JSON.stringify({
        event: 'payment.failed',
        payload: {
          payment: {
            entity: {
              id: 'pay_2',
              order_id: 'order_2',
              amount: 100,
              error_description: 'Insufficient funds',
            },
          },
        },
      }),
    )
    const ignoredBody = Buffer.from(
      JSON.stringify({ event: 'payment.authorized', payload: { payment: { entity: { order_id: 'order_3' } } } }),
    )
    const noEntityBody = Buffer.from(JSON.stringify({ event: 'payment.captured', payload: {} }))

    expect(() => provider.parseWebhook(capturedBody, {})).toThrow(
      'Webhook signature verification failed',
    )
    expect(() =>
      provider.parseWebhook(capturedBody, { 'x-razorpay-signature': 'bad' }),
    ).toThrow('Webhook signature verification failed')

    const headers = (body: Buffer) => ({ 'x-razorpay-signature': webhookSignature(body) })

    expect(provider.parseWebhook(capturedBody, headers(capturedBody))).toEqual([
      {
        providerOrderId: 'order_1',
        providerPaymentId: 'pay_1',
        outcome: 'SUCCEEDED',
        amountPaise: 194700,
        failureReason: null,
      },
    ])
    expect(provider.parseWebhook(failedBody, headers(failedBody))).toEqual([
      {
        providerOrderId: 'order_2',
        providerPaymentId: 'pay_2',
        outcome: 'FAILED',
        amountPaise: 100,
        failureReason: 'Insufficient funds',
      },
    ])
    expect(provider.parseWebhook(ignoredBody, headers(ignoredBody))).toEqual([])
    expect(provider.parseWebhook(noEntityBody, headers(noEntityBody))).toEqual([])
  })

  it('refunds through the provider API', async () => {
    const provider = await razorpayProvider()

    const noPaymentId = await rejection(
      provider.refund({ providerOrderId: 'order_1', providerPaymentId: null }, 194700),
    )
    expect(noPaymentId.name).toBe('ProviderRequestError')
    expect(noPaymentId.status).toBe(422)

    const fetchMock = stubFetchJson({ id: 'rfnd_123' })
    const result = await provider.refund(
      { providerOrderId: 'order_1', providerPaymentId: 'pay_1' },
      194700,
    )
    expect(result).toEqual({ refundId: 'rfnd_123' })
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.razorpay.com/v1/payments/pay_1/refund',
      expect.objectContaining({ method: 'POST' }),
    )

    stubFetchJson({})
    const fallback = await provider.refund(
      { providerOrderId: 'order_1', providerPaymentId: 'pay_2' },
      100,
    )
    expect(fallback.refundId).toMatch(/^rzp_refund_/)
  })
})
