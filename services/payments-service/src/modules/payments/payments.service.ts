import { randomUUID } from 'node:crypto'
import {
  PAYMENT_STATUS_TRANSITIONS,
  paymentProviderSchema,
  type Coverage,
  type Payment,
  type PaymentKind,
  type PaymentProviderName,
  type PaymentStatus,
  type PaymentsQuery,
  type PaymentProviderConfig,
  type Principal,
} from '@ehim/contracts'
import { env } from '../../config/env.ts'
import { paymentRepository } from './payments.container.ts'
import { coverageGateway, DownstreamError } from './payments.downstream.ts'
import {
  createPaymentProvider,
  InvalidWebhookSignatureError,
  ProviderConfigError,
  ProviderRequestError,
  type PaymentProvider,
} from './payments.provider.ts'
import type {
  PaymentEventRecord,
  PaymentRecord,
} from './payments.types.ts'

const ADMIN_ROLES = ['PLATFORM_ADMIN'] as const
const PAYABLE_COVERAGE_STATUSES = ['ACTIVE', 'LAPSED'] as const

const DEFAULT_LIST_LIMIT = 50

function hasAnyRole(principal: Principal, roles: readonly string[]) {
  return principal.roles.some((role) => roles.includes(role))
}

function toIso(date: Date) {
  return date.toISOString()
}

function toPaymentResponse(record: PaymentRecord): Payment {
  return {
    id: record.id,
    reference: record.reference,
    memberId: record.memberId,
    userId: record.userId,
    coverageId: record.coverageId,
    productId: record.productId,
    agentId: record.agentId,
    kind: record.kind,
    amountPaise: record.amountPaise,
    currency: 'INR',
    status: record.status,
    provider: record.provider,
    providerOrderId: record.providerOrderId,
    providerPaymentId: record.providerPaymentId,
    checkoutUrl: record.checkoutUrl,
    clientSecret: record.clientSecret,
    failureReason: record.failureReason,
    statusHistory: record.statusHistory,
    createdBy: record.createdBy,
    createdAt: toIso(record.createdAt),
    updatedAt: toIso(record.updatedAt),
  }
}

function paymentEvent(
  record: PaymentRecord,
  type: PaymentEventRecord['type'],
  status: PaymentStatus,
): Omit<PaymentEventRecord, 'id' | 'occurredAt'> {
  return {
    type,
    paymentId: record.id,
    reference: record.reference,
    memberId: record.memberId,
    coverageId: record.coverageId,
    productId: record.productId,
    agentId: record.agentId,
    kind: record.kind,
    amountPaise: record.amountPaise,
    currency: record.currency,
    status,
    provider: record.provider,
    providerPaymentId: record.providerPaymentId,
    failureReason: record.failureReason,
  }
}

function stateChangeEvent(
  record: PaymentRecord,
  status: PaymentStatus,
  overrides: Partial<Pick<PaymentRecord, 'providerPaymentId' | 'failureReason'>> = {},
): Omit<PaymentEventRecord, 'id' | 'occurredAt'> {
  return {
    ...paymentEvent(record, 'payments.payment.state_changed', status),
    providerPaymentId: overrides.providerPaymentId ?? record.providerPaymentId,
    failureReason: overrides.failureReason ?? record.failureReason,
  }
}

async function transitionRecord(
  record: PaymentRecord,
  toStatus: PaymentStatus,
  patch: Parameters<typeof paymentRepository.transitionPayment>[3],
  changedBy: string,
  note: string,
) {
  const allowed = PAYMENT_STATUS_TRANSITIONS[record.status] ?? []
  if (!allowed.includes(toStatus)) return undefined
  return paymentRepository.transitionPayment(
    record.id,
    [record.status],
    toStatus,
    patch,
    {
      status: toStatus,
      changedAt: new Date(),
      changedBy,
      note,
    },
    [stateChangeEvent(record, toStatus, patch)],
  )
}

function coverageFetchError(error: unknown) {
  if (error instanceof DownstreamError) {
    if (error.status === 404) return 'COVERAGE_NOT_FOUND' as const
    if (error.status === 403) return 'FORBIDDEN' as const
    return 'DOWNSTREAM_ERROR' as const
  }
  return 'DOWNSTREAM_ERROR' as const
}

type CreatePaymentResult =
  | { ok: true; payment: Payment; replayed: boolean }
  | {
      ok: false
      reason:
        | 'FORBIDDEN'
        | 'COVERAGE_NOT_FOUND'
        | 'COVERAGE_NOT_PAYABLE'
        | 'OPEN_PAYMENT_EXISTS'
        | 'PROVIDER_ERROR'
        | 'DOWNSTREAM_ERROR'
    }

export function getProviderCheckoutConfig(): PaymentProviderConfig {
  const parsed = paymentProviderSchema.safeParse(env.PAYMENT_PROVIDER)
  const provider = parsed.success ? parsed.data : 'mock'
  try {
    const instance = createPaymentProvider(provider)
    return { provider: instance.name, ...instance.checkoutConfig() }
  } catch {
    return { provider, publicKey: null, mode: null }
  }
}

export async function createPayment(
  principal: Principal,
  accessToken: string,
  idempotencyKey: string,
  input: { coverageId: string; kind?: PaymentKind | undefined },
): Promise<CreatePaymentResult> {
  const replayed = await paymentRepository.findPaymentByIdempotencyKey(
    principal.subject,
    idempotencyKey,
  )
  if (replayed) {
    return { ok: true, payment: toPaymentResponse(replayed), replayed: true }
  }

  let coverage: Coverage | undefined
  try {
    coverage = await coverageGateway.getCoverage(accessToken, input.coverageId)
  } catch (error) {
    return { ok: false, reason: coverageFetchError(error) }
  }
  if (!coverage) return { ok: false, reason: 'COVERAGE_NOT_FOUND' }

  const isAdmin = hasAnyRole(principal, ADMIN_ROLES)
  if (coverage.userId !== principal.subject && !isAdmin) {
    return { ok: false, reason: 'FORBIDDEN' }
  }
  if (
    !PAYABLE_COVERAGE_STATUSES.includes(
      coverage.status as (typeof PAYABLE_COVERAGE_STATUSES)[number],
    )
  ) {
    return { ok: false, reason: 'COVERAGE_NOT_PAYABLE' }
  }

  const open = await paymentRepository.findOpenPaymentByCoverageId(coverage.id)
  if (open) {
    return { ok: false, reason: 'OPEN_PAYMENT_EXISTS' }
  }

  const provider = createPaymentProvider()
  const paymentId = `pay_${randomUUID()}`
  let order
  try {
    order = await provider.createOrder({
      paymentId,
      reference: paymentId,
      amountPaise: coverage.premium.totalPremiumPaise,
      currency: 'INR',
      description: `Premium ${coverage.id}`,
    })
  } catch (error) {
    if (error instanceof ProviderConfigError || error instanceof ProviderRequestError) {
      return { ok: false, reason: 'PROVIDER_ERROR' }
    }
    throw error
  }

  try {
    const created = await paymentRepository.createPaymentWithOutbox(
      {
        id: paymentId,
        memberId: coverage.memberId,
        userId: coverage.userId,
        coverageId: coverage.id,
        productId: coverage.productId,
        agentId: coverage.agentId,
        kind: input.kind ?? 'PREMIUM',
        amountPaise: coverage.premium.totalPremiumPaise,
        currency: 'INR',
        provider: provider.name,
        providerOrderId: order.providerOrderId,
        checkoutUrl: order.checkoutUrl,
        clientSecret: order.clientSecret ?? null,
        createdBy: principal.subject,
        idempotencyKey,
      },
      {
        type: 'payments.payment.initiated',
        paymentId: '',
        reference: '',
        memberId: coverage.memberId,
        coverageId: coverage.id,
        productId: coverage.productId,
        agentId: coverage.agentId,
        kind: input.kind ?? 'PREMIUM',
        amountPaise: coverage.premium.totalPremiumPaise,
        currency: 'INR',
        status: 'PENDING',
        provider: provider.name,
      },
    )
    return { ok: true, payment: toPaymentResponse(created), replayed: false }
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      (error as { code?: number }).code === 11000
    ) {
      const byKey = await paymentRepository.findPaymentByIdempotencyKey(
        principal.subject,
        idempotencyKey,
      )
      if (byKey) {
        return { ok: true, payment: toPaymentResponse(byKey), replayed: true }
      }
      return { ok: false, reason: 'OPEN_PAYMENT_EXISTS' }
    }
    throw error
  }
}

export async function listPayments(
  principal: Principal,
  query: PaymentsQuery,
): Promise<Payment[]> {
  const isAdmin = hasAnyRole(principal, ADMIN_ROLES)
  const records = await paymentRepository.listPayments({
    ...(query.status ? { status: query.status } : {}),
    ...(query.coverageId ? { coverageId: query.coverageId } : {}),
    ...(query.memberId ? { memberId: query.memberId } : {}),
    ...(!isAdmin ? { userId: principal.subject } : {}),
    limit: query.limit ?? DEFAULT_LIST_LIMIT,
  })
  return records.map(toPaymentResponse)
}

export async function getPayment(
  principal: Principal,
  paymentId: string,
): Promise<Payment | 'FORBIDDEN' | undefined> {
  const record = await paymentRepository.findPaymentById(paymentId)
  if (!record) return undefined
  if (record.userId === principal.subject || hasAnyRole(principal, ADMIN_ROLES)) {
    return toPaymentResponse(record)
  }
  return 'FORBIDDEN'
}

type PaymentActionResult =
  | { ok: true; payment: Payment }
  | { ok: false; reason: string }

export async function cancelPayment(
  principal: Principal,
  paymentId: string,
): Promise<PaymentActionResult> {
  const record = await paymentRepository.findPaymentById(paymentId)
  if (!record) return { ok: false, reason: 'NOT_FOUND' }
  if (record.userId !== principal.subject && !hasAnyRole(principal, ADMIN_ROLES)) {
    return { ok: false, reason: 'FORBIDDEN' }
  }
  const updated = await transitionRecord(
    record,
    'CANCELLED',
    {},
    principal.subject,
    'Payment cancelled',
  )
  if (!updated) return { ok: false, reason: 'INVALID_TRANSITION' }
  return { ok: true, payment: toPaymentResponse(updated) }
}

export async function refundPayment(
  principal: Principal,
  paymentId: string,
): Promise<PaymentActionResult> {
  if (!hasAnyRole(principal, ADMIN_ROLES)) return { ok: false, reason: 'FORBIDDEN' }
  const record = await paymentRepository.findPaymentById(paymentId)
  if (!record) return { ok: false, reason: 'NOT_FOUND' }

  const provider = createPaymentProvider(record.provider)
  try {
    await provider.refund(
      {
        providerOrderId: record.providerOrderId,
        providerPaymentId: record.providerPaymentId,
      },
      record.amountPaise,
    )
  } catch (error) {
    if (error instanceof ProviderConfigError || error instanceof ProviderRequestError) {
      return { ok: false, reason: 'PROVIDER_ERROR' }
    }
    throw error
  }

  const updated = await transitionRecord(
    record,
    'REFUNDED',
    {},
    principal.subject,
    'Payment refunded',
  )
  if (!updated) return { ok: false, reason: 'INVALID_TRANSITION' }
  return { ok: true, payment: toPaymentResponse(updated) }
}

export async function resolveMockPayment(
  principal: Principal,
  paymentId: string,
  outcome: 'SUCCEEDED' | 'FAILED',
  failureReason?: string,
): Promise<PaymentActionResult> {
  const provider = createPaymentProvider()
  if (provider.name !== 'mock') {
    return { ok: false, reason: 'MOCK_PROVIDER_DISABLED' }
  }
  const record = await paymentRepository.findPaymentById(paymentId)
  if (!record) return { ok: false, reason: 'NOT_FOUND' }
  if (record.userId !== principal.subject && !hasAnyRole(principal, ADMIN_ROLES)) {
    return { ok: false, reason: 'FORBIDDEN' }
  }
  const toStatus = outcome === 'SUCCEEDED' ? 'SUCCEEDED' : 'FAILED'
  const updated = await transitionRecord(
    record,
    toStatus,
    outcome === 'FAILED'
      ? { failureReason: (failureReason ?? 'Mock payment failed').slice(0, 500) }
      : { providerPaymentId: `mock_pay_${randomUUID()}` },
    principal.subject,
    outcome === 'SUCCEEDED' ? 'Mock payment captured' : 'Mock payment failed',
  )
  if (!updated) return { ok: false, reason: 'INVALID_TRANSITION' }
  return { ok: true, payment: toPaymentResponse(updated) }
}

type WebhookApplyResult =
  | { ok: true; received: number; applied: number }
  | { ok: false; reason: 'UNKNOWN_PROVIDER' | 'PROVIDER_NOT_CONFIGURED' | 'INVALID_SIGNATURE' }

export async function applyProviderWebhook(
  providerName: string,
  rawBody: Buffer,
  headers: Record<string, string | string[] | undefined>,
): Promise<WebhookApplyResult> {
  if (!paymentProviderSchema.options.includes(providerName as PaymentProviderName)) {
    return { ok: false, reason: 'UNKNOWN_PROVIDER' }
  }

  let provider: PaymentProvider
  try {
    provider = createPaymentProvider(providerName as PaymentProviderName)
  } catch (error) {
    if (error instanceof ProviderConfigError) {
      return { ok: false, reason: 'PROVIDER_NOT_CONFIGURED' }
    }
    throw error
  }

  let events
  try {
    events = provider.parseWebhook(rawBody, headers)
  } catch (error) {
    if (error instanceof InvalidWebhookSignatureError) {
      return { ok: false, reason: 'INVALID_SIGNATURE' }
    }
    throw error
  }

  let applied = 0
  for (const event of events) {
    const record = await paymentRepository.findPaymentByProviderOrderId(
      event.providerOrderId,
    )
    if (!record || record.provider !== provider.name) continue
    const updated = await applyProviderEvent(
      record,
      event,
      `webhook:${provider.name}`,
      `Provider webhook ${event.outcome.toLowerCase()}`,
    )
    if (updated) applied += 1
  }

  return { ok: true, received: events.length, applied }
}

async function applyProviderEvent(
  record: PaymentRecord,
  event: {
    providerOrderId: string
    providerPaymentId: string | null
    outcome: 'SUCCEEDED' | 'FAILED'
    amountPaise: number | null
    failureReason: string | null
  },
  changedBy: string,
  note: string,
) {
  const toStatus = event.outcome === 'SUCCEEDED' ? 'SUCCEEDED' : 'FAILED'
  const allowed = PAYMENT_STATUS_TRANSITIONS[record.status] ?? []
  if (!allowed.includes(toStatus)) return undefined
  const patch: Parameters<typeof paymentRepository.transitionPayment>[3] = {}
  if (event.providerPaymentId != null) patch.providerPaymentId = event.providerPaymentId
  if (event.failureReason != null) patch.failureReason = event.failureReason
  return transitionRecord(record, toStatus, patch, changedBy, note)
}

type VerifyCheckoutResult =
  | { ok: true; payment: Payment }
  | {
      ok: false
      reason:
        | 'NOT_FOUND'
        | 'FORBIDDEN'
        | 'INVALID_TRANSITION'
        | 'PROVIDER_NOT_SUPPORTED'
        | 'INVALID_SIGNATURE'
        | 'PROVIDER_ERROR'
    }

export async function verifyCheckout(
  principal: Principal,
  paymentId: string,
  payload: { orderId: string; paymentId: string; signature: string },
): Promise<VerifyCheckoutResult> {
  const record = await paymentRepository.findPaymentById(paymentId)
  if (!record) return { ok: false, reason: 'NOT_FOUND' }
  if (record.userId !== principal.subject && !hasAnyRole(principal, ADMIN_ROLES)) {
    return { ok: false, reason: 'FORBIDDEN' }
  }
  if (record.status !== 'PENDING') {
    return { ok: false, reason: 'INVALID_TRANSITION' }
  }
  if (record.providerOrderId !== payload.orderId) {
    return { ok: false, reason: 'INVALID_SIGNATURE' }
  }

  const provider = createPaymentProvider(record.provider)
  if (!provider.verifyCheckout) {
    return { ok: false, reason: 'PROVIDER_NOT_SUPPORTED' }
  }

  let event
  try {
    event = await provider.verifyCheckout(
      {
        providerOrderId: record.providerOrderId ?? '',
        amountPaise: record.amountPaise,
      },
      payload,
    )
  } catch (error) {
    if (error instanceof InvalidWebhookSignatureError) {
      return { ok: false, reason: 'INVALID_SIGNATURE' }
    }
    if (error instanceof ProviderConfigError || error instanceof ProviderRequestError) {
      return { ok: false, reason: 'PROVIDER_ERROR' }
    }
    throw error
  }

  if (!event) {
    return { ok: true, payment: toPaymentResponse(record) }
  }

  const updated = await applyProviderEvent(
    record,
    event,
    principal.subject,
    'Checkout verification',
  )
  if (!updated) return { ok: false, reason: 'INVALID_TRANSITION' }
  return { ok: true, payment: toPaymentResponse(updated) }
}

