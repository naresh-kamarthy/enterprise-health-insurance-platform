import request from 'supertest'
import { describe, expect, it } from 'vitest'
import type { Principal } from '@ehim/contracts'
import { app } from '../../app.ts'
import { testAccessToken } from '../../test/tokenHelper.ts'
import { stubCoverages } from '../../test/stubDownstreams.ts'
import { PaymentEventModel } from './infrastructure/mongoModels.ts'

const testPrincipals: Record<string, Principal> = {
  'member@example.com': { subject: 'usr_member_test', roles: ['POLICYHOLDER'], displayName: 'Test Member' },
  'other@example.com': { subject: 'usr_other_test', roles: ['POLICYHOLDER'], displayName: 'Other Member' },
  'admin@example.com': { subject: 'usr_admin_test', roles: ['PLATFORM_ADMIN'], displayName: 'Test Admin' },
}

async function login(email: string) {
  const principal = testPrincipals[email]
  if (!principal) throw new Error(`Unknown test user: ${email}`)
  return testAccessToken(principal)
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` }
}

let idemCounter = 0
function idemKey() {
  idemCounter += 1
  return `pay-idem-${String(idemCounter).padStart(6, '0')}`
}

let covCounter = 0
function freshCoverage() {
  covCounter += 1
  const id = `cov_test_${String(covCounter).padStart(3, '0')}`
  const base = stubCoverages.get('cov_active')
  if (!base) throw new Error('missing stub coverage')
  stubCoverages.set(id, { ...base, id })
  return id
}

async function createPayment(token: string, coverageId = 'cov_active', key = idemKey()) {
  return request(app)
    .post('/api/v1/payments')
    .set(auth(token))
    .set('Idempotency-Key', key)
    .send({ coverageId })
}

describe('payments', () => {
  it('rejects unauthenticated requests and missing idempotency keys', async () => {
    const anonymous = await request(app)
      .post('/api/v1/payments')
      .set('Idempotency-Key', idemKey())
      .send({ coverageId: 'cov_active' })
    expect(anonymous.status).toBe(401)

    const token = await login('member@example.com')
    const missingKey = await request(app)
      .post('/api/v1/payments')
      .set(auth(token))
      .send({ coverageId: 'cov_active' })
    expect(missingKey.status).toBe(400)
  })

  it('creates a pending mock payment idempotently and writes an outbox event', async () => {
    const token = await login('member@example.com')
    const coverageId = freshCoverage()
    const key = idemKey()

    const first = await createPayment(token, coverageId, key)
    expect(first.status).toBe(201)
    expect(first.body.status).toBe('PENDING')
    expect(first.body.provider).toBe('mock')
    expect(first.body.reference).toMatch(/^PAY-\d{4}-\d{6}$/)
    expect(first.body.amountPaise).toBe(194700)
    expect(first.body.currency).toBe('INR')
    expect(first.body.coverageId).toBe(coverageId)

    const outbox = await PaymentEventModel.find({
      paymentId: first.body.id,
      type: 'payments.payment.initiated',
    }).lean()
    expect(outbox).toHaveLength(1)
    expect(outbox[0]?.status).toBe('PENDING')
    expect(outbox[0]?.publishedAt).toBeNull()

    const replay = await createPayment(token, coverageId, key)
    expect(replay.status).toBe(200)
    expect(replay.body.id).toBe(first.body.id)
  })

  it('rejects payments for other users, missing coverages, and non-payable statuses', async () => {
    const token = await login('member@example.com')
    const otherToken = await login('other@example.com')

    const forbidden = await createPayment(otherToken, 'cov_active')
    expect(forbidden.status).toBe(403)

    const missing = await createPayment(token, 'cov_missing')
    expect(missing.status).toBe(404)

    const cancelled = await createPayment(token, 'cov_cancelled')
    expect(cancelled.status).toBe(409)
    expect(cancelled.body.error.code).toBe('COVERAGE_NOT_PAYABLE')
  })

  it('blocks a second open payment for the same coverage', async () => {
    const token = await login('member@example.com')
    const coverageId = freshCoverage()
    const first = await createPayment(token, coverageId)
    expect(first.status).toBe(201)

    const second = await createPayment(token, coverageId)
    expect(second.status).toBe(409)
    expect(second.body.error.code).toBe('OPEN_PAYMENT_EXISTS')
  })

  it('resolves a mock payment and emits a state-change event', async () => {
    const token = await login('member@example.com')
    const created = await createPayment(token, freshCoverage())
    const paymentId = created.body.id

    const resolved = await request(app)
      .post(`/api/v1/payments/${paymentId}/resolve-mock`)
      .set(auth(token))
      .send({ outcome: 'SUCCEEDED' })
    expect(resolved.status).toBe(200)
    expect(resolved.body.status).toBe('SUCCEEDED')
    expect(resolved.body.providerPaymentId).toMatch(/^mock_pay_/)

    const events = await PaymentEventModel.find({
      paymentId,
      type: 'payments.payment.state_changed',
    }).lean()
    expect(events).toHaveLength(1)
    expect(events[0]?.status).toBe('SUCCEEDED')
  })

  it('fails a pending payment via mock resolution and records the reason', async () => {
    const token = await login('member@example.com')
    const created = await createPayment(token, freshCoverage())
    const paymentId = created.body.id

    const failed = await request(app)
      .post(`/api/v1/payments/${paymentId}/resolve-mock`)
      .set(auth(token))
      .send({ outcome: 'FAILED', failureReason: 'Card declined' })
    expect(failed.status).toBe(200)
    expect(failed.body.status).toBe('FAILED')
    expect(failed.body.failureReason).toBe('Card declined')
  })

  it('cancels a pending payment and rejects invalid transitions', async () => {
    const token = await login('member@example.com')
    const created = await createPayment(token, freshCoverage())
    const paymentId = created.body.id

    const cancelled = await request(app)
      .post(`/api/v1/payments/${paymentId}/cancel`)
      .set(auth(token))
    expect(cancelled.status).toBe(200)
    expect(cancelled.body.status).toBe('CANCELLED')

    const again = await request(app)
      .post(`/api/v1/payments/${paymentId}/cancel`)
      .set(auth(token))
    expect(again.status).toBe(409)
  })

  it('lists payments scoped to the caller and allows admin refund', async () => {
    const token = await login('member@example.com')
    const adminToken = await login('admin@example.com')

    const created = await createPayment(token, freshCoverage())
    const paymentId = created.body.id
    await request(app)
      .post(`/api/v1/payments/${paymentId}/resolve-mock`)
      .set(auth(token))
      .send({ outcome: 'SUCCEEDED' })

    const mine = await request(app)
      .get('/api/v1/payments')
      .set(auth(token))
    expect(mine.status).toBe(200)
    expect(mine.body.payments.some((p: { id: string }) => p.id === paymentId)).toBe(true)

    const otherToken = await login('other@example.com')
    const others = await request(app)
      .get('/api/v1/payments')
      .set(auth(otherToken))
    expect(others.body.payments.some((p: { id: string }) => p.id === paymentId)).toBe(false)

    const memberRefund = await request(app)
      .post(`/api/v1/payments/${paymentId}/refund`)
      .set(auth(token))
    expect(memberRefund.status).toBe(403)

    const refunded = await request(app)
      .post(`/api/v1/payments/${paymentId}/refund`)
      .set(auth(adminToken))
    expect(refunded.status).toBe(200)
    expect(refunded.body.status).toBe('REFUNDED')
  })

  it('rejects unknown webhook providers and unconfigured real providers', async () => {
    const unknown = await request(app)
      .post('/api/v1/payments/webhooks/nope')
      .set('content-type', 'application/json')
      .send({})
    expect(unknown.status).toBe(404)

    const razorpay = await request(app)
      .post('/api/v1/payments/webhooks/razorpay')
      .set('content-type', 'application/json')
      .send({})
    expect(razorpay.status).toBe(400)
    expect(razorpay.body.error.code).toBe('PROVIDER_NOT_CONFIGURED')

    const mock = await request(app)
      .post('/api/v1/payments/webhooks/mock')
      .set('content-type', 'application/json')
      .send({})
    expect(mock.status).toBe(200)
    expect(mock.body).toEqual({ received: 0, applied: 0 })
  })
})

describe('payments edge cases', () => {
  it('validates create-payment bodies', async () => {
    const token = await login('member@example.com')

    const missingCoverage = await request(app)
      .post('/api/v1/payments')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({})
    expect(missingCoverage.status).toBe(400)
    expect(missingCoverage.body.error.code).toBe('VALIDATION_ERROR')

    const malformedKey = await request(app)
      .post('/api/v1/payments')
      .set(auth(token))
      .set('Idempotency-Key', 'short')
      .send({ coverageId: 'cov_active' })
    expect(malformedKey.status).toBe(400)
  })

  it('serves checkout config for the active provider', async () => {
    const token = await login('member@example.com')

    const response = await request(app)
      .get('/api/v1/payments/config')
      .set(auth(token))
    expect(response.status).toBe(200)
    expect(response.body).toEqual({ provider: 'mock', publicKey: null, mode: null })
  })

  it('fetches a single payment with owner scoping', async () => {
    const token = await login('member@example.com')
    const otherToken = await login('other@example.com')
    const adminToken = await login('admin@example.com')
    const created = await createPayment(token, freshCoverage())
    const paymentId = created.body.id

    const own = await request(app)
      .get(`/api/v1/payments/${paymentId}`)
      .set(auth(token))
    expect(own.status).toBe(200)
    expect(own.body.id).toBe(paymentId)

    const forbidden = await request(app)
      .get(`/api/v1/payments/${paymentId}`)
      .set(auth(otherToken))
    expect(forbidden.status).toBe(403)

    const adminView = await request(app)
      .get(`/api/v1/payments/${paymentId}`)
      .set(auth(adminToken))
    expect(adminView.status).toBe(200)

    const missing = await request(app)
      .get('/api/v1/payments/pay_does_not_exist')
      .set(auth(token))
    expect(missing.status).toBe(404)
  })

  it('filters the payment list by status and coverage', async () => {
    const token = await login('member@example.com')
    const coverageId = freshCoverage()
    const created = await createPayment(token, coverageId)
    const paymentId = created.body.id

    const pending = await request(app)
      .get('/api/v1/payments?status=PENDING')
      .set(auth(token))
    expect(pending.status).toBe(200)
    expect(pending.body.payments.every((p: { status: string }) => p.status === 'PENDING')).toBe(true)
    expect(pending.body.payments.some((p: { id: string }) => p.id === paymentId)).toBe(true)

    const byCoverage = await request(app)
      .get(`/api/v1/payments?coverageId=${coverageId}`)
      .set(auth(token))
    expect(byCoverage.body.payments.map((p: { id: string }) => p.id)).toEqual([paymentId])

    const invalid = await request(app)
      .get('/api/v1/payments?status=NOT_A_STATUS')
      .set(auth(token))
    expect(invalid.status).toBe(400)
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('rejects cancel and resolve-mock for unknown or foreign payments', async () => {
    const token = await login('member@example.com')
    const otherToken = await login('other@example.com')
    const created = await createPayment(token, freshCoverage())
    const paymentId = created.body.id

    const missingCancel = await request(app)
      .post('/api/v1/payments/pay_missing/cancel')
      .set(auth(token))
    expect(missingCancel.status).toBe(404)

    const foreignCancel = await request(app)
      .post(`/api/v1/payments/${paymentId}/cancel`)
      .set(auth(otherToken))
    expect(foreignCancel.status).toBe(403)

    const missingResolve = await request(app)
      .post('/api/v1/payments/pay_missing/resolve-mock')
      .set(auth(token))
      .send({ outcome: 'SUCCEEDED' })
    expect(missingResolve.status).toBe(404)

    const foreignResolve = await request(app)
      .post(`/api/v1/payments/${paymentId}/resolve-mock`)
      .set(auth(otherToken))
      .send({ outcome: 'SUCCEEDED' })
    expect(foreignResolve.status).toBe(403)

    const badOutcome = await request(app)
      .post(`/api/v1/payments/${paymentId}/resolve-mock`)
      .set(auth(token))
      .send({ outcome: 'MAYBE' })
    expect(badOutcome.status).toBe(400)
    expect(badOutcome.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('rejects resolving an already-resolved payment', async () => {
    const token = await login('member@example.com')
    const created = await createPayment(token, freshCoverage())
    const paymentId = created.body.id

    await request(app)
      .post(`/api/v1/payments/${paymentId}/resolve-mock`)
      .set(auth(token))
      .send({ outcome: 'SUCCEEDED' })

    const again = await request(app)
      .post(`/api/v1/payments/${paymentId}/resolve-mock`)
      .set(auth(token))
      .send({ outcome: 'FAILED', failureReason: 'too late' })
    expect(again.status).toBe(400)
    expect(again.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('validates verify-checkout payloads and provider support', async () => {
    const token = await login('member@example.com')
    const otherToken = await login('other@example.com')
    const created = await createPayment(token, freshCoverage())
    const payment = created.body

    const badPayload = await request(app)
      .post(`/api/v1/payments/${payment.id}/verify`)
      .set(auth(token))
      .send({ orderId: 'order_1' })
    expect(badPayload.status).toBe(400)
    expect(badPayload.body.error.code).toBe('VALIDATION_ERROR')

    const missing = await request(app)
      .post('/api/v1/payments/pay_missing/verify')
      .set(auth(token))
      .send({ orderId: 'o', paymentId: 'p', signature: 's' })
    expect(missing.status).toBe(404)

    const foreign = await request(app)
      .post(`/api/v1/payments/${payment.id}/verify`)
      .set(auth(otherToken))
      .send({ orderId: payment.providerOrderId, paymentId: 'p', signature: 's' })
    expect(foreign.status).toBe(403)

    // Mock payments carry no checkout verification support.
    const unsupported = await request(app)
      .post(`/api/v1/payments/${payment.id}/verify`)
      .set(auth(token))
      .send({ orderId: payment.providerOrderId, paymentId: 'p', signature: 's' })
    expect(unsupported.status).toBe(409)
    expect(unsupported.body.error.code).toBe('PROVIDER_NOT_SUPPORTED')

    // A mismatched order id is rejected as an invalid signature.
    const wrongOrder = await request(app)
      .post(`/api/v1/payments/${payment.id}/verify`)
      .set(auth(token))
      .send({ orderId: 'order_WRONG', paymentId: 'p', signature: 's' })
    expect(wrongOrder.status).toBe(401)
    expect(wrongOrder.body.error.code).toBe('INVALID_SIGNATURE')
  })

  it('rejects verify-checkout on non-pending payments', async () => {
    const token = await login('member@example.com')
    const created = await createPayment(token, freshCoverage())
    const payment = created.body
    await request(app)
      .post(`/api/v1/payments/${payment.id}/resolve-mock`)
      .set(auth(token))
      .send({ outcome: 'SUCCEEDED' })

    const response = await request(app)
      .post(`/api/v1/payments/${payment.id}/verify`)
      .set(auth(token))
      .send({ orderId: payment.providerOrderId, paymentId: 'p', signature: 's' })
    expect(response.status).toBe(409)
  })

  it('rejects refunds for unknown, foreign, or non-succeeded payments', async () => {
    const token = await login('member@example.com')
    const otherToken = await login('other@example.com')
    const adminToken = await login('admin@example.com')
    const created = await createPayment(token, freshCoverage())
    const paymentId = created.body.id

    const missing = await request(app)
      .post('/api/v1/payments/pay_missing/refund')
      .set(auth(adminToken))
    expect(missing.status).toBe(404)

    const foreign = await request(app)
      .post(`/api/v1/payments/${paymentId}/refund`)
      .set(auth(otherToken))
    // other@example.com is not an admin — forbidden before lookup.
    expect(foreign.status).toBe(403)

    // Still PENDING — refund requires a SUCCEEDED payment.
    const pending = await request(app)
      .post(`/api/v1/payments/${paymentId}/refund`)
      .set(auth(adminToken))
    expect(pending.status).toBe(409)
    expect(pending.body.error.code).toBe('INVALID_TRANSITION')
  })
})
