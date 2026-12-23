import type {
  DocumentStatus,
  DocumentSubjectType,
  DocumentVerificationVerdict,
} from '@ehim/contracts'

export type DocumentEventType = 'claims.document.uploaded'

export type DocumentRecord = {
  id: string
  reference: string
  subjectType: DocumentSubjectType
  subjectId: string
  memberId: string | null
  userId: string
  fileName: string
  contentType: string
  sizeBytes: number
  sha256: string
  storageKey: string
  status: DocumentStatus
  verification: DocumentVerificationRecord | null
  idempotencyKey: string
  createdAt: Date
  scannedAt: Date | null
  supersededAt: Date | null
}

export type DocumentVerificationRecord = {
  engine: string
  verdict: DocumentVerificationVerdict
  confidence: number
  summary: string
  flags: string[]
  verifiedAt: Date
}

export type DocumentEventRecord = {
  id: string
  type: DocumentEventType
  documentId: string
  subjectType: DocumentSubjectType
  subjectId: string
  memberId: string | null
  status?: DocumentStatus
  occurredAt: Date
}

export type CreateDocumentInput = {
  subjectType: DocumentSubjectType
  subjectId: string
  memberId: string | null
  userId: string
  fileName: string
  contentType: string
  sizeBytes: number
  sha256: string
  storageKey: string
  status: DocumentStatus
  verification?: DocumentVerificationRecord | null
  idempotencyKey: string
  scannedAt: Date | null
}

export type DocumentSubjectFilter = {
  subjectType: DocumentSubjectType
  subjectId: string
}
