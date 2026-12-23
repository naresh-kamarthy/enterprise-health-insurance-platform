import type {
  IntakeStatusHistoryEntry,
  PaymentKind,
  PaymentProviderName,
  PaymentStatus,
} from '@ehim/contracts'

export type PaymentRecord = {
  id: string
  reference: string
  memberId: string
  userId: string
  coverageId: string
  productId: string | null
  agentId: string | null
  kind: PaymentKind
  amountPaise: number
  currency: 'INR'
  status: PaymentStatus
  provider: PaymentProviderName
  providerOrderId: string | null
  providerPaymentId: string | null
  checkoutUrl: string | null
  clientSecret: string | null
  failureReason: string | null
  statusHistory: IntakeStatusHistoryEntry[]
  createdBy: string
  idempotencyKey: string
  createdAt: Date
  updatedAt: Date
}

export type CreatePaymentInput = {
  id: string
  memberId: string
  userId: string
  coverageId: string
  productId: string | null
  agentId: string | null
  kind: PaymentKind
  amountPaise: number
  currency: 'INR'
  provider: PaymentProviderName
  providerOrderId: string
  checkoutUrl: string | null
  clientSecret: string | null
  createdBy: string
  idempotencyKey: string
}

export type PaymentTransitionPatch = Partial<{
  providerPaymentId: string | null
  checkoutUrl: string | null
  clientSecret: string | null
  failureReason: string | null
}>

export type PaymentListFilter = {
  status?: PaymentStatus
  coverageId?: string
  memberId?: string
  userId?: string
  limit: number
}

export type PaymentEventType =
  | 'payments.payment.initiated'
  | 'payments.payment.state_changed'

export type PaymentEventRecord = {
  id: string
  type: PaymentEventType
  paymentId: string
  reference: string
  memberId: string
  coverageId: string
  productId: string | null
  agentId: string | null
  kind: PaymentKind
  amountPaise: number
  currency: 'INR'
  status: PaymentStatus
  provider: PaymentProviderName
  providerPaymentId?: string | null
  failureReason?: string | null
  occurredAt: Date
}
