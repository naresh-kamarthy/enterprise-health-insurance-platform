import type {
  PaymentEventRecord,
  PaymentListFilter,
  PaymentRecord,
  PaymentTransitionPatch,
  CreatePaymentInput,
} from './payments.types.ts'

export interface PaymentRepository {
  createPaymentWithOutbox(
    input: CreatePaymentInput,
    event: Omit<PaymentEventRecord, 'id' | 'occurredAt'>,
  ): Promise<PaymentRecord>

  findPaymentById(id: string): Promise<PaymentRecord | undefined>

  findPaymentByProviderOrderId(
    providerOrderId: string,
  ): Promise<PaymentRecord | undefined>

  findPaymentByIdempotencyKey(
    createdBy: string,
    key: string,
  ): Promise<PaymentRecord | undefined>

  findOpenPaymentByCoverageId(
    coverageId: string,
  ): Promise<PaymentRecord | undefined>

  transitionPayment(
    id: string,
    fromStatuses: PaymentRecord['status'][],
    toStatus: PaymentRecord['status'],
    patch: PaymentTransitionPatch,
    historyEntry: {
      status: string
      changedAt: Date
      changedBy: string
      note: string | null
    },
    events: Array<Omit<PaymentEventRecord, 'id' | 'occurredAt'>>,
  ): Promise<PaymentRecord | undefined>

  listPayments(filter: PaymentListFilter): Promise<PaymentRecord[]>
}
