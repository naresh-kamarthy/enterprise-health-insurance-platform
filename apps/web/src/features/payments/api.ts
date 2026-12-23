import {
  createPaymentRequestSchema,
  paymentCheckoutVerificationSchema,
  paymentMockResolutionRequestSchema,
  paymentProviderConfigSchema,
  paymentSchema,
  paymentsResponseSchema,
  type CreatePaymentRequest,
  type Payment,
  type PaymentProviderConfig,
  type PaymentStatus,
} from '@ehim/contracts'
import { fetchAuthorizedJson } from '@/shared/lib/http'

function toQuery(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value))
  }
  const qs = search.toString()
  return qs ? `?${qs}` : ''
}

export async function listPayments(options?: {
  status?: PaymentStatus | undefined
  coverageId?: string | undefined
  memberId?: string | undefined
  limit?: number | undefined
}): Promise<Payment[]> {
  const body = await fetchAuthorizedJson(
    `/api/v1/payments${toQuery({
      status: options?.status,
      coverageId: options?.coverageId,
      memberId: options?.memberId,
      limit: options?.limit,
    })}`,
  )
  return paymentsResponseSchema.parse(body).payments
}

export async function getPayment(paymentId: string): Promise<Payment> {
  const body = await fetchAuthorizedJson(`/api/v1/payments/${encodeURIComponent(paymentId)}`)
  return paymentSchema.parse(body)
}

export async function fetchPaymentProviderConfig(): Promise<PaymentProviderConfig> {
  const body = await fetchAuthorizedJson('/api/v1/payments/config')
  return paymentProviderConfigSchema.parse(body)
}

export async function createPayment(input: CreatePaymentRequest): Promise<Payment> {
  const body = await fetchAuthorizedJson('/api/v1/payments', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': crypto.randomUUID(),
    },
    body: JSON.stringify(createPaymentRequestSchema.parse(input)),
  })
  return paymentSchema.parse(body)
}

export async function verifyPaymentCheckout(
  paymentId: string,
  payload: { orderId: string; paymentId: string; signature: string },
): Promise<Payment> {
  const body = await fetchAuthorizedJson(
    `/api/v1/payments/${encodeURIComponent(paymentId)}/verify`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(paymentCheckoutVerificationSchema.parse(payload)),
    },
  )
  return paymentSchema.parse(body)
}

const mockResolutionResponseSchema = paymentSchema

export async function resolveMockPayment(
  paymentId: string,
  outcome: 'SUCCEEDED' | 'FAILED',
  failureReason?: string,
): Promise<Payment> {
  const body = await fetchAuthorizedJson(
    `/api/v1/payments/${encodeURIComponent(paymentId)}/resolve-mock`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        paymentMockResolutionRequestSchema.parse({
          outcome,
          ...(failureReason ? { failureReason } : {}),
        }),
      ),
    },
  )
  return mockResolutionResponseSchema.parse(body)
}
