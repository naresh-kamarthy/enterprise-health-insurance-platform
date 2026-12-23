import type { DocumentSubjectType } from '@ehim/contracts'
import type {
  CreateDocumentInput,
  DocumentEventRecord,
  DocumentRecord,
  DocumentSubjectFilter,
} from './documents.types.ts'

export interface DocumentRepository {
  createDocumentWithOutbox(
    document: CreateDocumentInput,
    event: Omit<DocumentEventRecord, 'id' | 'occurredAt' | 'documentId'>,
  ): Promise<DocumentRecord>
  findDocumentById(id: string): Promise<DocumentRecord | undefined>
  findDocumentByIdempotencyKey(
    userId: string,
    key: string,
  ): Promise<DocumentRecord | undefined>
  findDocumentBySubjectAndHash(
    subjectType: DocumentSubjectFilter['subjectType'],
    subjectId: string,
    sha256: string,
  ): Promise<DocumentRecord | undefined>
  listDocumentsForSubject(
    filter: DocumentSubjectFilter,
  ): Promise<DocumentRecord[]>
  listDocumentsByUploader(
    userId: string,
    subjectTypes: DocumentSubjectType[],
  ): Promise<DocumentRecord[]>
  supersedeDocumentsForSubject(
    subjectType: DocumentSubjectFilter['subjectType'],
    subjectId: string,
    keepDocumentId: string,
  ): Promise<void>
}
