import { env } from '../../config/env.ts'
import { connectMongo } from '../../infrastructure/mongo.ts'
import { MongoPaymentRepository } from './payments.mongoRepository.ts'
import type { PaymentRepository } from './payments.repository.ts'
import type {
  CreatePaymentInput,
  PaymentEventRecord,
  PaymentListFilter,
  PaymentRecord,
  PaymentTransitionPatch,
} from './payments.types.ts'

class UninitializedPaymentRepository implements PaymentRepository {
  private fail(): never {
    throw new Error('Payments repository has not been initialized')
  }

  createPaymentWithOutbox(
    _input: CreatePaymentInput,
    _event: Omit<PaymentEventRecord, 'id' | 'occurredAt'>,
  ): Promise<PaymentRecord> {
    return this.fail()
  }

  findPaymentById(_id: string): Promise<PaymentRecord | undefined> {
    return this.fail()
  }

  findPaymentByProviderOrderId(
    _providerOrderId: string,
  ): Promise<PaymentRecord | undefined> {
    return this.fail()
  }

  findPaymentByIdempotencyKey(
    _createdBy: string,
    _key: string,
  ): Promise<PaymentRecord | undefined> {
    return this.fail()
  }

  findOpenPaymentByCoverageId(
    _coverageId: string,
  ): Promise<PaymentRecord | undefined> {
    return this.fail()
  }

  transitionPayment(
    _id: string,
    _fromStatuses: PaymentRecord['status'][],
    _toStatus: PaymentRecord['status'],
    _patch: PaymentTransitionPatch,
    _historyEntry: {
      status: string
      changedAt: Date
      changedBy: string
      note: string | null
    },
    _events: Array<Omit<PaymentEventRecord, 'id' | 'occurredAt'>>,
  ): Promise<PaymentRecord | undefined> {
    return this.fail()
  }

  listPayments(_filter: PaymentListFilter): Promise<PaymentRecord[]> {
    return this.fail()
  }
}

class DelegatingPaymentRepository implements PaymentRepository {
  private delegate: PaymentRepository = new UninitializedPaymentRepository()

  setDelegate(repository: PaymentRepository) {
    this.delegate = repository
  }

  createPaymentWithOutbox(
    input: CreatePaymentInput,
    event: Omit<PaymentEventRecord, 'id' | 'occurredAt'>,
  ) {
    return this.delegate.createPaymentWithOutbox(input, event)
  }

  findPaymentById(id: string) {
    return this.delegate.findPaymentById(id)
  }

  findPaymentByProviderOrderId(providerOrderId: string) {
    return this.delegate.findPaymentByProviderOrderId(providerOrderId)
  }

  findPaymentByIdempotencyKey(createdBy: string, key: string) {
    return this.delegate.findPaymentByIdempotencyKey(createdBy, key)
  }

  findOpenPaymentByCoverageId(coverageId: string) {
    return this.delegate.findOpenPaymentByCoverageId(coverageId)
  }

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
  ) {
    return this.delegate.transitionPayment(
      id,
      fromStatuses,
      toStatus,
      patch,
      historyEntry,
      events,
    )
  }

  listPayments(filter: PaymentListFilter) {
    return this.delegate.listPayments(filter)
  }
}

export const paymentRepository = new DelegatingPaymentRepository()

export async function initPaymentRepository() {
  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI is required for payment persistence')
  }
  await connectMongo()
  paymentRepository.setDelegate(new MongoPaymentRepository())
}
