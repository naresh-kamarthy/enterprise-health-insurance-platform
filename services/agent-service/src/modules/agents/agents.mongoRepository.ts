import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import type { FieldCipher } from '@ehim/security'
import type { AgentRepository } from './agents.repository.ts'
import type {
  AgentEventRecord,
  AgentListFilter,
  AgentRecord,
  CreateAgentInput,
  UpdateAgentInput,
} from './agents.types.ts'
import {
  AgentCounterModel,
  AgentEventModel,
  AgentModel,
} from './infrastructure/mongoModels.ts'

type StoredStatusHistoryEntry = {
  status: string
  changedAt: Date
  changedBy: string
  note?: string | null
}

type AgentDocument = {
  _id: string
  reference: string
  userId?: string | null
  fullName: string
  email?: string | null
  phone?: string | null
  agencyId?: string | null
  parentAgentId?: string | null
  licenseNumber: string
  licenseExpiry?: Date | null
  status: AgentRecord['status']
  territory?: string | null
  productIds: string[]
  assignedMemberIds: string[]
  statusHistory: StoredStatusHistoryEntry[]
  createdBy: string
  idempotencyKey: string
  createdAt: Date
  updatedAt: Date
}

function decryptNullableString(
  cipher: FieldCipher,
  value: string | null | undefined,
): string | null {
  if (value === null || value === undefined) return null
  return cipher.decrypt(value) as string
}

/**
 * Converts a MongoDB document to an AgentRecord, decrypting field-level
 * encrypted values (fullName, email, phone, licenseNumber and status-history
 * notes) back to plaintext.
 * @param document - The MongoDB document to convert.
 * @param cipher - The field cipher used to decrypt sensitive values.
 * @returns The corresponding AgentRecord.
 */
function toAgent(document: AgentDocument, cipher: FieldCipher): AgentRecord {
  return {
    id: document._id,
    reference: document.reference,
    userId: document.userId ?? null,
    fullName: cipher.decrypt(document.fullName) as string,
    email: decryptNullableString(cipher, document.email),
    phone: decryptNullableString(cipher, document.phone),
    agencyId: document.agencyId ?? null,
    parentAgentId: document.parentAgentId ?? null,
    licenseNumber: cipher.decrypt(document.licenseNumber) as string,
    licenseExpiry: document.licenseExpiry
      ? document.licenseExpiry.toISOString().slice(0, 10)
      : null,
    status: document.status,
    territory: document.territory ?? null,
    productIds: document.productIds ?? [],
    assignedMemberIds: document.assignedMemberIds ?? [],
    statusHistory: document.statusHistory.map((entry) => ({
      status: entry.status,
      changedAt: entry.changedAt.toISOString(),
      changedBy: entry.changedBy,
      note: decryptNullableString(cipher, entry.note),
    })),
    createdBy: document.createdBy,
    idempotencyKey: document.idempotencyKey,
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
  }
}

/**
 * Creates an outbox document for an agent event.
 * @param event - The agent event data.
 * @param occurredAt - The timestamp when the event occurred.
 * @returns The outbox document.
 */
function outboxDocument(
  event: Omit<AgentEventRecord, 'id' | 'occurredAt'>,
  occurredAt: Date,
) {
  return {
    _id: `evt_${randomUUID()}`,
    type: event.type,
    agentId: event.agentId,
    reference: event.reference,
    status: event.status,
    agencyId: event.agencyId,
    parentAgentId: event.parentAgentId,
    occurredAt,
  }
}

/**
 * Generates the next unique reference for an agent based on the current year.
 * @param session - The MongoDB client session for transaction support.
 * @param now - The current date and time.
 * @returns The next unique reference.
 */
async function nextReference(session: mongoose.ClientSession, now: Date) {
  const year = now.getUTCFullYear()
  const counter = await AgentCounterModel.findOneAndUpdate(
    { _id: `AGT:${year}` },
    { $inc: { seq: 1 }, $setOnInsert: { _id: `AGT:${year}` } },
    { upsert: true, returnDocument: 'after', session },
  ).lean()
  return `AGT-${year}-${String(counter.seq).padStart(6, '0')}`
}

/**
 * Converts an UpdateAgentInput patch to a MongoDB $set object, encrypting
 * field-level sensitive values before they are persisted.
 * @param patch - The UpdateAgentInput patch.
 * @param cipher - The field cipher used to encrypt sensitive values.
 * @returns The corresponding $set object for MongoDB update.
 */
function patchToSet(patch: UpdateAgentInput, cipher: FieldCipher) {
  const $set: Record<string, unknown> = { updatedAt: new Date() }
  if (patch.userId !== undefined) $set.userId = patch.userId
  if (patch.fullName !== undefined) $set.fullName = cipher.encrypt(patch.fullName)
  if (patch.email !== undefined) {
    $set.email = patch.email === null ? null : cipher.encrypt(patch.email)
  }
  if (patch.phone !== undefined) {
    $set.phone = patch.phone === null ? null : cipher.encrypt(patch.phone)
  }
  if (patch.agencyId !== undefined) $set.agencyId = patch.agencyId
  if (patch.parentAgentId !== undefined) $set.parentAgentId = patch.parentAgentId
  if (patch.licenseNumber !== undefined) {
    $set.licenseNumber = cipher.encrypt(patch.licenseNumber)
  }
  if (patch.licenseExpiry !== undefined) {
    $set.licenseExpiry = patch.licenseExpiry ? new Date(patch.licenseExpiry) : null
  }
  if (patch.territory !== undefined) $set.territory = patch.territory
  if (patch.productIds !== undefined) $set.productIds = patch.productIds
  return $set
}


export class MongoAgentRepository implements AgentRepository {
  private readonly cipher: FieldCipher

  constructor(cipher: FieldCipher) {
    this.cipher = cipher
  }

  async createAgentWithOutbox(
    input: CreateAgentInput,
    event: Omit<AgentEventRecord, 'id' | 'occurredAt'>,
  ) {
    const session = await mongoose.startSession()
    try {
      let created: AgentRecord | undefined
      await session.withTransaction(async () => {
        const now = new Date()
        const agent: AgentDocument = {
          _id: `agt_${randomUUID()}`,
          reference: await nextReference(session, now),
          userId: input.userId,
          fullName: this.cipher.encrypt(input.fullName),
          email: input.email === null ? null : this.cipher.encrypt(input.email),
          phone: input.phone === null ? null : this.cipher.encrypt(input.phone),
          agencyId: input.agencyId,
          parentAgentId: input.parentAgentId,
          licenseNumber: this.cipher.encrypt(input.licenseNumber),
          licenseExpiry: input.licenseExpiry ? new Date(input.licenseExpiry) : null,
          status: 'PENDING',
          territory: input.territory,
          productIds: input.productIds,
          assignedMemberIds: [],
          statusHistory: [
            {
              status: 'PENDING',
              changedAt: now,
              changedBy: input.createdBy,
              note: this.cipher.encrypt('Agent registered'),
            },
          ],
          createdBy: input.createdBy,
          idempotencyKey: input.idempotencyKey,
          createdAt: now,
          updatedAt: now,
        }
        await AgentModel.create([agent], { session })
        await AgentEventModel.create(
          [
            outboxDocument(
              {
                ...event,
                agentId: agent._id,
                reference: agent.reference,
                status: 'PENDING',
                agencyId: input.agencyId,
                parentAgentId: input.parentAgentId,
              },
              now,
            ),
          ],
          { session },
        )
        created = toAgent(agent, this.cipher)
      })
      if (!created) throw new Error('Agent creation did not produce a record')
      return created
    } finally {
      await session.endSession()
    }
  }
  
  /**
   * Finds an agent by its unique identifier.
   * @param id - The unique identifier of the agent.
   * @returns A promise that resolves to the AgentRecord if found, or undefined if not found.
   */
  async findAgentById(id: string) {
    const document: AgentDocument | null = await AgentModel.findById(id).lean()
    return document ? toAgent(document, this.cipher) : undefined
  }

  /**
   * Finds an agent by its idempotency key and the creator's identifier.
   * @param createdBy - The identifier of the user who created the agent.
   * @param key - The idempotency key.
   * @returns A promise that resolves to the AgentRecord if found, or undefined if not found.
   */
  async findAgentByIdempotencyKey(createdBy: string, key: string) {
    const document: AgentDocument | null = await AgentModel.findOne({
      createdBy,
      idempotencyKey: key,
    }).lean()
    return document ? toAgent(document, this.cipher) : undefined
  }

  /**
   * Finds an agent by the associated user identifier.
   * @param userId - The unique identifier of the user associated with the agent.
   * @returns A promise that resolves to the AgentRecord if found, or undefined if not found.
   */
  async findAgentByUserId(userId: string) {
    const document: AgentDocument | null = await AgentModel.findOne({ userId }).lean()
    return document ? toAgent(document, this.cipher) : undefined
  }

  /**
   * Finds the agent a member is assigned to.
   * @param memberId - The member profile identifier stored in assignedMemberIds.
   * @returns A promise that resolves to the AgentRecord if found, or undefined if not found.
   */
  async findAgentByAssignedMemberId(memberId: string) {
    const document: AgentDocument | null = await AgentModel.findOne({
      assignedMemberIds: memberId,
    }).lean()
    return document ? toAgent(document, this.cipher) : undefined
  }

  /**
   * Updates an agent's information based on the provided patch.
   * @param id - The unique identifier of the agent to update.
   * @param patch - The patch containing the updates.
   * @returns A promise that resolves to the updated AgentRecord if found, or undefined if not found.
   */
  async updateAgent(id: string, patch: UpdateAgentInput) {
    const document: AgentDocument | null = await AgentModel.findByIdAndUpdate(
      id,
      { $set: patchToSet(patch, this.cipher) },
      { returnDocument: 'after' },
    ).lean()
    return document ? toAgent(document, this.cipher) : undefined
  }

  /**
   * Transitions an agent's status from one or more specified statuses to a new status.
   * @param id - The unique identifier of the agent.
   * @param fromStatuses - The list of statuses from which the agent can transition.
   * @param toStatus - The new status to which the agent will be transitioned.
   * @param historyEntry - The entry to add to the agent's status history.
   * @param event - The event to create for the status transition.
   * @returns A promise that resolves to the updated AgentRecord if found, or undefined if not found.
   */
  async transitionAgentStatus(
    id: string,
    fromStatuses: AgentRecord['status'][],
    toStatus: AgentRecord['status'],
    historyEntry: {
      status: string
      changedAt: Date
      changedBy: string
      note: string | null
    },
    event: Omit<AgentEventRecord, 'id' | 'occurredAt'>,
  ) {
    const session = await mongoose.startSession()
    try {
      let updated: AgentRecord | undefined
      await session.withTransaction(async () => {
        const now = new Date()
        const storedHistoryEntry = {
          ...historyEntry,
          note:
            historyEntry.note === null ? null : this.cipher.encrypt(historyEntry.note),
        }
        const document: AgentDocument | null = await AgentModel.findOneAndUpdate(
          { _id: id, status: { $in: fromStatuses } },
          {
            $set: { status: toStatus, updatedAt: now },
            $push: { statusHistory: storedHistoryEntry },
          },
          { returnDocument: 'after', session },
        ).lean()
        if (!document) return
        await AgentEventModel.create(
          [
            outboxDocument(
              {
                ...event,
                agentId: id,
                reference: document.reference,
                status: toStatus,
                agencyId: document.agencyId ?? null,
                parentAgentId: document.parentAgentId ?? null,
              },
              now,
            ),
          ],
          { session },
        )
        updated = toAgent(document, this.cipher)
      })
      return updated
    } finally {
      await session.endSession()
    }
  }

  /**
   * Adds a member to the list of assigned members for an agent.
   * @param id - The unique identifier of the agent.
   * @param memberId - The unique identifier of the member to assign.
   * @returns A promise that resolves to the updated AgentRecord if found, or undefined if not found.
   */
  async addAssignedMember(id: string, memberId: string) {
    const document: AgentDocument | null = await AgentModel.findOneAndUpdate(
      { _id: id, assignedMemberIds: { $ne: memberId } },
      { $addToSet: { assignedMemberIds: memberId }, $set: { updatedAt: new Date() } },
      { returnDocument: 'after' },
    ).lean()
    return document ? toAgent(document, this.cipher) : undefined
  }

  /**
   * Removes a member from the list of assigned members for an agent.
   * @param id - The unique identifier of the agent.
   * @param memberId - The unique identifier of the member to unassign.
   * @returns A promise that resolves to the updated AgentRecord if found, or undefined if not found.
   */
  async removeAssignedMember(id: string, memberId: string) {
    const document: AgentDocument | null = await AgentModel.findOneAndUpdate(
      { _id: id, assignedMemberIds: memberId },
      { $pull: { assignedMemberIds: memberId }, $set: { updatedAt: new Date() } },
      { returnDocument: 'after' },
    ).lean()
    return document ? toAgent(document, this.cipher) : undefined
  }

  /**
   * Lists agents based on the provided filter criteria.
   * @param filter - The filter criteria for listing agents.
   * @returns A promise that resolves to an array of AgentRecords matching the filter.
   */
  async listAgents(filter: AgentListFilter) {
    const query: Record<string, unknown> = {}
    if (filter.status) query.status = filter.status
    if (filter.agencyId) query.agencyId = filter.agencyId
    if (filter.parentAgentId) query.parentAgentId = filter.parentAgentId
    if (filter.userId) query.userId = filter.userId
    const documents: AgentDocument[] = await AgentModel.find(query)
      .sort({ createdAt: -1 })
      .limit(filter.limit)
      .lean()
    return documents.map((document) => toAgent(document, this.cipher))
  }
}
