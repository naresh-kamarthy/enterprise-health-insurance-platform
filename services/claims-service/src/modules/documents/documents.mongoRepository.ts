import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import { decryptField, encryptField } from '../../platform/fieldEncryption.ts'
import type { DocumentSubjectType } from '@ehim/contracts'
import type { DocumentRepository } from './documents.repository.ts'
import type {
  CreateDocumentInput,
  DocumentEventRecord,
  DocumentRecord,
  DocumentVerificationRecord,
} from './documents.types.ts'
import {
  DocumentCounterModel,
  DocumentEventModel,
  DocumentModel,
} from './infrastructure/mongoModels.ts'

type DocumentDocument = {
  _id: string
  reference: string
  subjectType: DocumentRecord['subjectType']
  subjectId: string
  memberId?: string | null
  userId: string
  fileName: string
  contentType: string
  sizeBytes: number
  sha256: string
  storageKey: string
  status: DocumentRecord['status']
  verification?: DocumentVerificationRecord | null
  idempotencyKey: string
  createdAt: Date
  scannedAt?: Date | null
  supersededAt?: Date | null
}

/**
 * Converts a MongoDB document representation to a DocumentRecord.
 * @param document - The MongoDB document to convert.
 * @returns The corresponding DocumentRecord.
 */
function toDocument(document: DocumentDocument): DocumentRecord {
  return {
    id: document._id,
    reference: document.reference,
    subjectType: document.subjectType,
    subjectId: document.subjectId,
    memberId: document.memberId ?? null,
    userId: document.userId,
    fileName: decryptField<string>(document.fileName),
    contentType: document.contentType,
    sizeBytes: document.sizeBytes,
    sha256: document.sha256,
    storageKey: document.storageKey,
    status: document.status,
    verification: document.verification
      ? { ...document.verification, summary: decryptField<string>(document.verification.summary) }
      : null,
    idempotencyKey: document.idempotencyKey,
    createdAt: document.createdAt,
    scannedAt: document.scannedAt ?? null,
    supersededAt: document.supersededAt ?? null,
  }
}

/**
 * Creates an outbox document for a given event.
 * @param event - The event data to be recorded in the outbox.
 * @param occurredAt - The timestamp when the event occurred.
 * @returns The outbox document.
 */
function outboxDocument(
  event: Omit<DocumentEventRecord, 'id' | 'occurredAt'>,
  occurredAt: Date,
) {
  return {
    _id: `evt_${randomUUID()}`,
    type: event.type,
    documentId: event.documentId,
    subjectType: event.subjectType,
    subjectId: event.subjectId,
    memberId: event.memberId,
    status: event.status,
    occurredAt,
  }
}

/**
 * Generates the next unique reference for a document based on the current year.
 * @param session - The MongoDB client session for transaction management.
 * @param now - The current date and time.
 * @returns The next unique reference.
 */
async function nextReference(session: mongoose.ClientSession, now: Date) {
  const year = now.getUTCFullYear()
  const counter = await DocumentCounterModel.findOneAndUpdate(
    { _id: `DOC:${year}` },
    { $inc: { seq: 1 }, $setOnInsert: { _id: `DOC:${year}` } },
    { upsert: true, returnDocument: 'after', session },
  ).lean()
  return `DOC-${year}-${String(counter.seq).padStart(6, '0')}`
}

export class MongoDocumentRepository implements DocumentRepository {
  async createDocumentWithOutbox(
    input: CreateDocumentInput,
    event: Omit<DocumentEventRecord, 'id' | 'occurredAt' | 'documentId'>,
  ) {
    const session = await mongoose.startSession()
    try {
      let created: DocumentRecord | undefined
      await session.withTransaction(async () => {
        const now = new Date()
        const document = {
          _id: `doc_${randomUUID()}`,
          reference: await nextReference(session, now),
          subjectType: input.subjectType,
          subjectId: input.subjectId,
          memberId: input.memberId,
          userId: input.userId,
          fileName: encryptField(input.fileName),
          contentType: input.contentType,
          sizeBytes: input.sizeBytes,
          sha256: input.sha256,
          storageKey: input.storageKey,
          status: input.status,
          verification: input.verification
            ? { ...input.verification, summary: encryptField(input.verification.summary) }
            : null,
          idempotencyKey: input.idempotencyKey,
          createdAt: now,
          scannedAt: input.scannedAt,
          supersededAt: null,
        }
        await DocumentModel.create([document], { session })
        await DocumentEventModel.create(
          [
            outboxDocument(
              { ...event, documentId: document._id },
              now,
            ),
          ],
          { session },
        )
        created = toDocument(document)
      })
      if (!created) throw new Error('Document creation did not produce a record')
      return created
    } finally {
      await session.endSession()
    }
  }

  /**
   * Finds a document by its unique identifier.
   * @param id - The unique identifier of the document.
   * @returns A promise that resolves to the DocumentRecord if found, or undefined if not found.
   */
  async findDocumentById(id: string) {
    const document: DocumentDocument | null = await DocumentModel.findById(id).lean()
    return document ? toDocument(document) : undefined
  }

  /**
   * Finds a document by its idempotency key and the associated user's identifier.
   * @param userId - The unique identifier of the user associated with the document.
   * @param key - The idempotency key of the document.
   * @returns A promise that resolves to the DocumentRecord if found, or undefined if not found.
   */
  async findDocumentByIdempotencyKey(userId: string, key: string) {
    const document: DocumentDocument | null = await DocumentModel.findOne({
      userId,
      idempotencyKey: key,
    })
      .lean()
    return document ? toDocument(document) : undefined
  }

  /**
   * Finds a document by its subject type, subject identifier, and SHA-256 hash.
   * @param subjectType - The type of the subject associated with the document.
   * @param subjectId - The unique identifier of the subject associated with the document.
   * @param sha256 - The SHA-256 hash of the document.
   * @returns A promise that resolves to the DocumentRecord if found, or undefined if not found.
   */
  async findDocumentBySubjectAndHash(
    subjectType: DocumentRecord['subjectType'],
    subjectId: string,
    sha256: string,
  ) {
    const document: DocumentDocument | null = await DocumentModel.findOne({
      subjectType,
      subjectId,
      sha256,
      supersededAt: null,
    })
      .lean()
    return document ? toDocument(document) : undefined
  }

  /**
   * Lists documents for a given subject based on the provided filter criteria.
   * @param filter - The filter criteria containing subject type and subject identifier.
   * @returns A promise that resolves to an array of DocumentRecords matching the filter.
   */
  async listDocumentsForSubject(filter: { subjectType: DocumentRecord['subjectType']; subjectId: string }) {
    const documents: DocumentDocument[] = await DocumentModel.find({
      subjectType: filter.subjectType,
      subjectId: filter.subjectId,
      supersededAt: null,
    })
      .sort({ createdAt: -1 })
      .lean()
    return documents.map(toDocument)
  }

  /**
   * Lists documents uploaded by a given user, restricted to the provided
   * subject types (used for staff KYC review of member identity documents).
   * @param userId - The uploader's user id (document.uploadedBy).
   * @param subjectTypes - Subject types to include.
   * @returns A promise that resolves to matching DocumentRecords.
   */
  async listDocumentsByUploader(userId: string, subjectTypes: DocumentSubjectType[]) {
    const documents: DocumentDocument[] = await DocumentModel.find({
      userId,
      subjectType: { $in: subjectTypes },
      supersededAt: null,
    })
      .sort({ createdAt: -1 })
      .lean()
    return documents.map(toDocument)
  }

  /**
   * Soft-hides every other document for a subject by stamping supersededAt.
   * Used for single-document subjects (member/dependent identity proofs) so a
   * replacement upload becomes the only visible document while the previous
   * record stays in the database for audit.
   * @param subjectType - The type of the subject.
   * @param subjectId - The subject identifier.
   * @param keepDocumentId - The document that remains visible.
   */
  async supersedeDocumentsForSubject(
    subjectType: DocumentRecord['subjectType'],
    subjectId: string,
    keepDocumentId: string,
  ) {
    await DocumentModel.updateMany(
      {
        subjectType,
        subjectId,
        _id: { $ne: keepDocumentId },
        supersededAt: null,
      },
      { $set: { supersededAt: new Date() } },
    )
  }
}
