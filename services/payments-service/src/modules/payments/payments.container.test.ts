import { afterEach, describe, expect, it, vi } from 'vitest'

const METHODS = [
  'createPaymentWithOutbox',
  'findPaymentById',
  'findPaymentByProviderOrderId',
  'findPaymentByIdempotencyKey',
  'findOpenPaymentByCoverageId',
  'transitionPayment',
  'listPayments',
] as const

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('payments container', () => {
  it('fails fast when the repository is not initialized', async () => {
    vi.resetModules()
    const { paymentRepository } = await import('./payments.container.ts')
    const repo = paymentRepository as unknown as Record<string, () => unknown>
    for (const method of METHODS) {
      expect(() => repo[method]()).toThrow(/not been initialized/)
    }
  })

  it('initPaymentRepository requires MONGODB_URI', async () => {
    const original = process.env.MONGODB_URI
    delete process.env.MONGODB_URI
    vi.resetModules()
    try {
      const { initPaymentRepository } = await import('./payments.container.ts')
      await expect(initPaymentRepository()).rejects.toThrow('MONGODB_URI is required')
    } finally {
      if (original !== undefined) process.env.MONGODB_URI = original
    }
  })
})
