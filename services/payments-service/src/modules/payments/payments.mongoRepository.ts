import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import {
  encryptField,
  encryptOptionalField,
  decryptOptionalField,
} from '../../platform/fieldEncryption.ts'
import type { PaymentRepository } from './payments.repository.ts'
import type {
  CreatePaymentInput,
  PaymentEventRecord,
  PaymentListFilter,
  PaymentRecord,
  PaymentTransitionPatch,
} from './payments.types.ts'
import {
  PaymentCounterModel,
  PaymentEventModel,
  PaymentModel,
} from './infrastructure/mongoModels.ts'

type StoredStatusHistoryEntry = {
  status: string
  changedAt: Date
  changedBy: string
  note?: string | null
}

type PaymentDocument = {
  _id: string
  reference: string
  memberId: string
  userId: string
  coverageId: string
  productId?: string | null
  agentId?: string | null
  kind: PaymentRecord['kind']
  amountPaise: number
  currency: 'INR'
  status: PaymentRecord['status']
  provider: PaymentRecord['provider']
  providerOrderId?: string | null
  providerPaymentId?: string | null
  checkoutUrl?: string | null
  clientSecret?: string | null
  failureReason?: string | null
  statusHistory: StoredStatusHistoryEntry[]
  createdBy: string
  idempotencyKey: string
  createdAt: Date
  updatedAt: Date
}

// clientSecret, checkoutUrl, failureReason and status-history notes are stored
// as AES-256-GCM ciphertext (`ehim-enc-v1:...`); providerOrderId and
// providerPaymentId stay plaintext because webhook handlers look them up.
function toPayment(document: PaymentDocument): PaymentRecord {
  return {
    id: document._id,
    reference: document.reference,
    memberId: document.memberId,
    userId: document.userId,
    coverageId: document.coverageId,
    productId: document.productId ?? null,
    agentId: document.agentId ?? null,
    kind: document.kind,
    amountPaise: document.amountPaise,
    currency: 'INR',
    status: document.status,
    provider: document.provider,
    providerOrderId: document.providerOrderId ?? null,
    providerPaymentId: document.providerPaymentId ?? null,
    checkoutUrl: decryptOptionalField<string>(document.checkoutUrl),
    clientSecret: decryptOptionalField<string>(document.clientSecret),
    failureReason: decryptOptionalField<string>(document.failureReason),
    statusHistory: document.statusHistory.map((entry) => ({
      status: entry.status,
      changedAt: entry.changedAt.toISOString(),
      changedBy: entry.changedBy,
      note: decryptOptionalField<string>(entry.note),
    })),
    createdBy: document.createdBy,
    idempotencyKey: document.idempotencyKey,
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
  }
}

function outboxDocuments(
  events: Array<Omit<PaymentEventRecord, 'id' | 'occurredAt'>>,
  occurredAt: Date,
) {
  return events.map((event) => ({
    _id: `evt_${randomUUID()}`,
    type: event.type,
    paymentId: event.paymentId,
    reference: event.reference,
    memberId: event.memberId,
    coverageId: event.coverageId,
    productId: event.productId,
    agentId: event.agentId,
    kind: event.kind,
    amountPaise: event.amountPaise,
    currency: event.currency,
    status: event.status,
    provider: event.provider,
    providerPaymentId: event.providerPaymentId ?? null,
    failureReason: event.failureReason ?? null,
    occurredAt,
  }))
}

async function nextReference(session: mongoose.ClientSession, now: Date) {
  const year = now.getUTCFullYear()
  const counter = await PaymentCounterModel.findOneAndUpdate(
    { _id: `PAY:${year}` },
    { $inc: { seq: 1 }, $setOnInsert: { _id: `PAY:${year}` } },
    { upsert: true, returnDocument: 'after', session },
  ).lean()
  return `PAY-${year}-${String(counter.seq).padStart(6, '0')}`
}

function patchToSet(patch: PaymentTransitionPatch) {
  const $set: Record<string, unknown> = { updatedAt: new Date() }
  if (patch.providerPaymentId !== undefined) $set.providerPaymentId = patch.providerPaymentId
  if (patch.checkoutUrl !== undefined) {
    $set.checkoutUrl = encryptOptionalField(patch.checkoutUrl)
  }
  if (patch.clientSecret !== undefined) {
    $set.clientSecret = encryptOptionalField(patch.clientSecret)
  }
  if (patch.failureReason !== undefined) {
    $set.failureReason = encryptOptionalField(patch.failureReason)
  }
  return $set
}

export class MongoPaymentRepository implements PaymentRepository {
  async createPaymentWithOutbox(
    input: CreatePaymentInput,
    event: Omit<PaymentEventRecord, 'id' | 'occurredAt'>,
  ) {
    const session = await mongoose.startSession()
    try {
      let created: PaymentRecord | undefined
      await session.withTransaction(async () => {
        const now = new Date()
        const payment = {
          _id: input.id,
          reference: await nextReference(session, now),
          memberId: input.memberId,
          userId: input.userId,
          coverageId: input.coverageId,
          productId: input.productId,
          agentId: input.agentId,
          kind: input.kind,
          amountPaise: input.amountPaise,
          currency: input.currency,
          status: 'PENDING' as const,
          provider: input.provider,
          providerOrderId: input.providerOrderId,
          providerPaymentId: null,
          checkoutUrl: encryptOptionalField(input.checkoutUrl),
          clientSecret: encryptOptionalField(input.clientSecret),
          failureReason: null,
          statusHistory: [
            {
              status: 'PENDING',
              changedAt: now,
              changedBy: input.createdBy,
              note: encryptField('Payment initiated'),
            },
          ],
          createdBy: input.createdBy,
          idempotencyKey: input.idempotencyKey,
          createdAt: now,
          updatedAt: now,
        }
        await PaymentModel.create([payment], { session })
        await PaymentEventModel.create(
          outboxDocuments(
            [
              {
                ...event,
                paymentId: payment._id,
                reference: payment.reference,
                memberId: payment.memberId,
                coverageId: payment.coverageId,
                status: 'PENDING',
              },
            ],
            now,
          ),
          { session },
        )
        created = toPayment(payment)
      })
      if (!created) throw new Error('Payment creation did not produce a record')
      return created
    } finally {
      await session.endSession()
    }
  }

  async findPaymentById(id: string) {
    const document: PaymentDocument | null = await PaymentModel.findById(id).lean()
    return document ? toPayment(document) : undefined
  }

  async findPaymentByProviderOrderId(providerOrderId: string) {
    const document: PaymentDocument | null = await PaymentModel.findOne({
      providerOrderId,
    }).lean()
    return document ? toPayment(document) : undefined
  }

  async findPaymentByIdempotencyKey(createdBy: string, key: string) {
    const document: PaymentDocument | null = await PaymentModel.findOne({
      createdBy,
      idempotencyKey: key,
    }).lean()
    return document ? toPayment(document) : undefined
  }

  async findOpenPaymentByCoverageId(coverageId: string) {
    const document: PaymentDocument | null = await PaymentModel.findOne({
      coverageId,
      status: 'PENDING',
    }).lean()
    return document ? toPayment(document) : undefined
  }

  async transitionPayment(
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
    const session = await mongoose.startSession()
    try {
      let updated: PaymentRecord | undefined
      await session.withTransaction(async () => {
        const now = new Date()
        const document: PaymentDocument | null = await PaymentModel.findOneAndUpdate(
          { _id: id, status: { $in: fromStatuses } },
          {
            $set: { status: toStatus, ...patchToSet(patch) },
            $push: {
              statusHistory: { ...historyEntry, note: encryptOptionalField(historyEntry.note) },
            },
          },
          { returnDocument: 'after', session },
        ).lean()
        if (!document) return
        const docs = outboxDocuments(
          events.map((event) => ({
            ...event,
            paymentId: id,
            reference: document.reference,
            memberId: document.memberId,
            coverageId: document.coverageId,
            status: toStatus,
          })),
          now,
        )
        await PaymentEventModel.create(docs, { session })
        updated = toPayment(document)
      })
      return updated
    } finally {
      await session.endSession()
    }
  }

  async listPayments(filter: PaymentListFilter) {
    const query: Record<string, unknown> = {}
    if (filter.status) query.status = filter.status
    if (filter.coverageId) query.coverageId = filter.coverageId
    if (filter.memberId) query.memberId = filter.memberId
    if (filter.userId) query.userId = filter.userId
    const documents: PaymentDocument[] = await PaymentModel.find(query)
      .sort({ createdAt: -1 })
      .limit(filter.limit)
      .lean()
    return documents.map(toPayment)
  }
}
