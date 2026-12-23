import { afterEach, describe, expect, it, vi } from 'vitest'
import { lastCall, stubJsonFetch } from '@/test/fetchStub'
import {
  createPayment,
  fetchPaymentProviderConfig,
  getPayment,
  listPayments,
  resolveMockPayment,
  verifyPaymentCheckout,
} from './api'

vi.mock('@ehim/contracts', () => import('@/test/contractsMock'))

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('payments api', () => {
  it('listPayments builds query params', async () => {
    const fetchMock = stubJsonFetch({ payments: [{ id: 'pay_1' }] })
    const payments = await listPayments({ status: 'SUCCEEDED', coverageId: 'cov_1', memberId: 'mbr_1', limit: 10 })
    expect(payments).toEqual([{ id: 'pay_1' }])
    expect(lastCall(fetchMock).url).toBe(
      '/api/v1/payments?status=SUCCEEDED&coverageId=cov_1&memberId=mbr_1&limit=10',
    )

    stubJsonFetch({ payments: [] })
    await listPayments()
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/payments')
  })

  it('getPayment and fetchPaymentProviderConfig hit their routes', async () => {
    stubJsonFetch({ id: 'pay_1' })
    await getPayment('pay/1')
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/payments/pay%2F1')

    stubJsonFetch({ provider: 'MOCK' })
    await fetchPaymentProviderConfig()
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/payments/config')
  })

  it('createPayment posts with an idempotency key', async () => {
    const fetchMock = stubJsonFetch({ id: 'pay_new' })
    await createPayment({ coverageId: 'cov_1' } as never)
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe('/api/v1/payments')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>)['Idempotency-Key']).toBeTruthy()
  })

  it('verifyPaymentCheckout posts checkout verification payload', async () => {
    const fetchMock = stubJsonFetch({ id: 'pay_1', status: 'SUCCEEDED' })
    const payload = { orderId: 'ord_1', paymentId: 'pay_razor', signature: 'sig' }
    await verifyPaymentCheckout('pay_1', payload)
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe('/api/v1/payments/pay_1/verify')
    expect(JSON.parse(init.body as string)).toEqual(payload)
  })

  it('resolveMockPayment includes failureReason only when provided', async () => {
    const fetchMock = stubJsonFetch({ id: 'pay_1' })
    await resolveMockPayment('pay_1', 'FAILED', 'card declined')
    expect(lastCall(fetchMock).url).toBe('/api/v1/payments/pay_1/resolve-mock')
    expect(JSON.parse(lastCall(fetchMock).init.body as string)).toEqual({
      outcome: 'FAILED',
      failureReason: 'card declined',
    })

    await resolveMockPayment('pay_1', 'SUCCEEDED')
    expect(JSON.parse(lastCall(fetchMock).init.body as string)).toEqual({
      outcome: 'SUCCEEDED',
    })
  })
})
