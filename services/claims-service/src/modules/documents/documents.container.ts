import { env } from '../../config/env.ts'
import { connectMongo } from '../../infrastructure/mongo.ts'
import { MongoDocumentRepository } from './documents.mongoRepository.ts'
import type { DocumentRepository } from './documents.repository.ts'
import { createDocumentStore, type DocumentStore } from './documents.store.ts'
import { createDocumentScanner, type DocumentScanner } from './documents.scanner.ts'
import type { DocumentSubjectType } from '@ehim/contracts'
import type {
  CreateDocumentInput,
  DocumentEventRecord,
  DocumentRecord,
  DocumentSubjectFilter,
} from './documents.types.ts'

class UninitializedDocumentRepository implements DocumentRepository {
  private fail(): never {
    throw new Error('Document repository has not been initialized')
  }

  createDocumentWithOutbox(
    _document: CreateDocumentInput,
    _event: Omit<DocumentEventRecord, 'id' | 'occurredAt' | 'documentId'>,
  ): Promise<DocumentRecord> {
    return this.fail()
  }

  findDocumentById(_id: string): Promise<DocumentRecord | undefined> {
    return this.fail()
  }

  findDocumentByIdempotencyKey(
    _userId: string,
    _key: string,
  ): Promise<DocumentRecord | undefined> {
    return this.fail()
  }

  findDocumentBySubjectAndHash(
    _subjectType: DocumentSubjectFilter['subjectType'],
    _subjectId: string,
    _sha256: string,
  ): Promise<DocumentRecord | undefined> {
    return this.fail()
  }

  listDocumentsForSubject(
    _filter: DocumentSubjectFilter,
  ): Promise<DocumentRecord[]> {
    return this.fail()
  }

  listDocumentsByUploader(
    _userId: string,
    _subjectTypes: DocumentSubjectType[],
  ): Promise<DocumentRecord[]> {
    return this.fail()
  }

  supersedeDocumentsForSubject(
    _subjectType: DocumentSubjectFilter['subjectType'],
    _subjectId: string,
    _keepDocumentId: string,
  ): Promise<void> {
    return this.fail()
  }
}

class DelegatingDocumentRepository implements DocumentRepository {
  private delegate: DocumentRepository = new UninitializedDocumentRepository()

  setDelegate(repository: DocumentRepository) {
    this.delegate = repository
  }

  createDocumentWithOutbox(
    document: CreateDocumentInput,
    event: Omit<DocumentEventRecord, 'id' | 'occurredAt' | 'documentId'>,
  ) {
    return this.delegate.createDocumentWithOutbox(document, event)
  }

  findDocumentById(id: string) {
    return this.delegate.findDocumentById(id)
  }

  findDocumentByIdempotencyKey(userId: string, key: string) {
    return this.delegate.findDocumentByIdempotencyKey(userId, key)
  }

  findDocumentBySubjectAndHash(
    subjectType: DocumentSubjectFilter['subjectType'],
    subjectId: string,
    sha256: string,
  ) {
    return this.delegate.findDocumentBySubjectAndHash(subjectType, subjectId, sha256)
  }

  listDocumentsForSubject(filter: DocumentSubjectFilter) {
    return this.delegate.listDocumentsForSubject(filter)
  }

  listDocumentsByUploader(userId: string, subjectTypes: DocumentSubjectType[]) {
    return this.delegate.listDocumentsByUploader(userId, subjectTypes)
  }

  supersedeDocumentsForSubject(
    subjectType: DocumentSubjectFilter['subjectType'],
    subjectId: string,
    keepDocumentId: string,
  ) {
    return this.delegate.supersedeDocumentsForSubject(subjectType, subjectId, keepDocumentId)
  }
}

export const documentRepository = new DelegatingDocumentRepository()

export const documentStore: DocumentStore = createDocumentStore()
export const documentScanner: DocumentScanner = createDocumentScanner()

export async function initDocumentRepository() {
  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI is required for the document repository')
  }

  await connectMongo()
  documentRepository.setDelegate(new MongoDocumentRepository())
}
