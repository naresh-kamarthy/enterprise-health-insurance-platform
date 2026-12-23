import { createHash, randomUUID } from 'node:crypto'
import type {
  DocumentSubjectType,
  PlatformDocument,
  Principal,
  UploadDocumentRequest,
} from '@ehim/contracts'
import { DOCUMENT_CONTENT_TYPES, documentSubjectTypeSchema } from '@ehim/contracts'
import { env } from '../../config/env.ts'
import { documentRepository, documentScanner, documentStore } from './documents.container.ts'
import { intakeRepository, memberDirectory } from '../intake/index.ts'
import {
  canViewIntakeRecord,
  resolveViewerProviderOrgId,
} from '../intake/intake.service.ts'
import { authorizeClaims } from '../../platform/abac.policies.ts'
import type { DocumentRecord } from './documents.types.ts'

// KYC documents a policyholder uploads for registration approval: their own
// member profile and any dependents.
const KYC_SUBJECT_TYPES: DocumentSubjectType[] = ['MEMBER_PROFILE', 'DEPENDENT']

const MAGIC_BYTES: Record<string, number[][]> = {
  'application/pdf': [[0x25, 0x50, 0x44, 0x46, 0x2d]],
  'image/png': [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  'image/jpeg': [[0xff, 0xd8, 0xff]],
}

const CONTENT_TYPE_EXTENSIONS: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
}

const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/

/** * Converts a DocumentRecord to a PlatformDocument response format.
 * @param record - The DocumentRecord to convert.
 * @returns The corresponding PlatformDocument.
 */
function toDocumentResponse(record: DocumentRecord): PlatformDocument {
  return {
    id: record.id,
    reference: record.reference,
    subjectType: record.subjectType,
    subjectId: record.subjectId,
    memberId: record.memberId,
    fileName: record.fileName,
    contentType: record.contentType,
    sizeBytes: record.sizeBytes,
    status: record.status,
    verification: record.verification
      ? {
          engine: record.verification.engine,
          verdict: record.verification.verdict,
          confidence: record.verification.confidence,
          summary: record.verification.summary,
          flags: record.verification.flags,
          verifiedAt: record.verification.verifiedAt.toISOString(),
        }
      : null,
    uploadedBy: record.userId,
    createdAt: record.createdAt.toISOString(),
    scannedAt: record.scannedAt ? record.scannedAt.toISOString() : null,
  }
}

type SubjectRecord = { userId: string; providerId: string | null; memberId: string }

/** * Resolves the subject record based on the principal, access token, subject type, and subject ID.
 * @param principal - The principal making the request.
 * @param accessToken - The access token for authentication.
 * @param subjectType - The type of the subject (e.g., CLAIM, PRIOR_AUTHORIZATION, MEMBER_PROFILE).
 * @param subjectId - The ID of the subject to resolve.
 * @returns A promise that resolves to the SubjectRecord if found, otherwise undefined.
 */
async function resolveSubject(
  principal: Principal,
  accessToken: string,
  subjectType: DocumentSubjectType,
  subjectId: string,
): Promise<SubjectRecord | undefined> {
  if (subjectType === 'CLAIM') {
    const claim = await intakeRepository.findClaimById(subjectId)
    return claim
      ? { userId: claim.userId, providerId: claim.providerId, memberId: claim.memberId }
      : undefined
  }
  if (subjectType === 'PRIOR_AUTHORIZATION') {
    const priorAuthorization = await intakeRepository.findPriorAuthorizationById(subjectId)
    return priorAuthorization
      ? {
          userId: priorAuthorization.userId,
          providerId: priorAuthorization.providerId,
          memberId: priorAuthorization.memberId,
        }
      : undefined
  }

  // Member identity documents are owner-scoped: member-service only serves
  // /me lookups to POLICYHOLDER principals, so other roles cannot resolve.
  if (!principal.roles.includes('POLICYHOLDER')) return undefined

  if (subjectType === 'MEMBER_PROFILE') {
    const profile = await memberDirectory.getMyMemberProfile(accessToken)
    return profile && profile.id === subjectId
      ? { userId: principal.subject, providerId: null, memberId: profile.id }
      : undefined
  }

  const dependent = (await memberDirectory.getMyDependents(accessToken)).find(
    (entry) => entry.id === subjectId,
  )
  return dependent
    ? { userId: principal.subject, providerId: null, memberId: dependent.memberId }
    : undefined
}

/** * Checks if the principal has access to the specified subject record.
 * @param principal - The principal making the request.
 * @param accessToken - The access token for authentication.
 * @param subject - The subject record to check access for.
 * @returns A promise that resolves to true if the principal can access the subject, otherwise false.
 */
async function canAccessSubject(
  principal: Principal,
  accessToken: string,
  subject: SubjectRecord,
) {
  const providerOrgId = await resolveViewerProviderOrgId(principal, accessToken)
  return canViewIntakeRecord(principal, subject, providerOrgId)
}

/** * Decodes and validates the uploaded document input.
 * @param input - The upload document request containing the document details.
 * @returns An object indicating whether the decoding was successful and the decoded bytes or an error reason.
 */
function decodeUpload(input: UploadDocumentRequest) {
  if (!documentSubjectTypeSchema.safeParse(input.subjectType).success) {
    return { ok: false as const, reason: 'INVALID_SUBJECT_TYPE' as const }
  }
  if (!DOCUMENT_CONTENT_TYPES.includes(input.contentType as (typeof DOCUMENT_CONTENT_TYPES)[number])) {
    return { ok: false as const, reason: 'UNSUPPORTED_FILE_TYPE' as const }
  }
  const normalized = input.contentBase64.replace(/\s+/g, '')
  if (!BASE64_PATTERN.test(normalized) || normalized.length % 4 !== 0) {
    return { ok: false as const, reason: 'INVALID_FILE_CONTENT' as const }
  }
  const bytes = Buffer.from(normalized, 'base64')
  if (bytes.length === 0) {
    return { ok: false as const, reason: 'INVALID_FILE_CONTENT' as const }
  }
  if (bytes.length > env.DOCUMENT_MAX_UPLOAD_BYTES) {
    return { ok: false as const, reason: 'FILE_TOO_LARGE' as const }
  }
  const signatures = MAGIC_BYTES[input.contentType] ?? []
  const matches = signatures.some((signature) =>
    signature.every((byte, index) => bytes[index] === byte),
  )
  if (!matches) {
    return { ok: false as const, reason: 'FILE_CONTENT_MISMATCH' as const }
  }
  return { ok: true as const, bytes }
}

/** * Builds the context line shown to the content verifier so it can judge
 * whether the document plausibly supports its subject (e.g. a medical bill
 * matching the claimed amount and diagnoses).
 */
async function buildScanContext(
  subjectType: DocumentSubjectType,
  subjectId: string,
): Promise<string | undefined> {
  if (subjectType === 'CLAIM') {
    const claim = await intakeRepository.findClaimById(subjectId)
    if (!claim) return undefined
    return [
      'Document attached to a medical claim.',
      `Claimed amount: ${(claim.claimedAmountPaise / 100).toLocaleString('en-IN')} INR`,
      `Service from: ${claim.serviceDateFrom.toISOString().slice(0, 10)}`,
      claim.serviceDateTo
        ? `Service to: ${claim.serviceDateTo.toISOString().slice(0, 10)}`
        : 'Single-day service',
      `Diagnosis codes: ${claim.diagnosisCodes.join(', ') || 'none'}`,
      `Procedure codes: ${claim.procedureCodes.join(', ') || 'none'}`,
      claim.description ? `Claim description: ${claim.description.slice(0, 300)}` : '',
    ]
      .filter((line) => line.length > 0)
      .join('\n')
  }

  if (subjectType === 'PRIOR_AUTHORIZATION') {
    const priorAuthorization =
      await intakeRepository.findPriorAuthorizationById(subjectId)
    if (!priorAuthorization) return undefined
    return [
      'Document attached to a prior-authorization request.',
      `Procedure code: ${priorAuthorization.procedureCode}`,
      priorAuthorization.procedureDescription
        ? `Procedure description: ${priorAuthorization.procedureDescription}`
        : '',
      `Service date: ${priorAuthorization.serviceDate.toISOString().slice(0, 10)}`,
      priorAuthorization.requestedAmountPaise !== null
        ? `Requested amount: ${(priorAuthorization.requestedAmountPaise / 100).toLocaleString('en-IN')} INR`
        : '',
    ]
      .filter((line) => line.length > 0)
      .join('\n')
  }

  if (KYC_SUBJECT_TYPES.includes(subjectType)) {
    return 'KYC identity document uploaded during member registration.'
  }

  return undefined
}

type UploadDocumentResult =
  | { ok: true; document: PlatformDocument; replayed: boolean }
  | {
      ok: false
      reason:
        | 'FORBIDDEN'
        | 'INVALID_SUBJECT_TYPE'
        | 'UNSUPPORTED_FILE_TYPE'
        | 'INVALID_FILE_CONTENT'
        | 'FILE_TOO_LARGE'
        | 'FILE_CONTENT_MISMATCH'
        | 'SUBJECT_NOT_FOUND'
        | 'DUPLICATE_SUBMISSION'
        | 'DOWNSTREAM_UNAVAILABLE'
    }

/** * Handles the document upload process, including validation, scanning, and storage.
 * @param principal - The principal making the request.
 * @param accessToken - The access token for authentication.
 * @param idempotencyKey - The idempotency key for the upload request.
 * @param input - The upload document request containing the document details.
 * @returns A promise that resolves to an UploadDocumentResult indicating the outcome of the upload process.
 */
export async function uploadDocument(
  principal: Principal,
  accessToken: string,
  idempotencyKey: string,
  input: UploadDocumentRequest,
): Promise<UploadDocumentResult> {
  if (!authorizeClaims(principal, 'document:upload').allowed) {
    return { ok: false, reason: 'FORBIDDEN' }
  }

  const decoded = decodeUpload(input)
  if (!decoded.ok) return decoded

  const subject = await resolveSubject(principal, accessToken, input.subjectType, input.subjectId)
  if (!subject) return { ok: false, reason: 'SUBJECT_NOT_FOUND' }

  const allowed = await canAccessSubject(principal, accessToken, subject)
  if (!allowed) return { ok: false, reason: 'SUBJECT_NOT_FOUND' }

  const replayed = await documentRepository.findDocumentByIdempotencyKey(
    principal.subject,
    idempotencyKey,
  )
  if (replayed) {
    return { ok: true, document: toDocumentResponse(replayed), replayed: true }
  }

  const sha256 = createHash('sha256').update(decoded.bytes).digest('hex')

  const duplicate = await documentRepository.findDocumentBySubjectAndHash(
    input.subjectType,
    input.subjectId,
    sha256,
  )
  if (duplicate) {
    return { ok: true, document: toDocumentResponse(duplicate), replayed: true }
  }

  const now = new Date()
  const storageKey = `documents/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${randomUUID()}.${CONTENT_TYPE_EXTENSIONS[input.contentType] ?? 'bin'}`

  try {
    await documentStore.put(storageKey, decoded.bytes)
  } catch {
    return { ok: false, reason: 'DOWNSTREAM_UNAVAILABLE' }
  }

  const scanContext = await buildScanContext(input.subjectType, input.subjectId)
  const scan = await documentScanner.scan({
    fileName: input.fileName,
    contentType: input.contentType,
    bytes: decoded.bytes,
    context: scanContext,
  })

  try {
    const created = await documentRepository.createDocumentWithOutbox(
      {
        subjectType: input.subjectType,
        subjectId: input.subjectId,
        memberId: subject.memberId,
        userId: principal.subject,
        fileName: input.fileName,
        contentType: input.contentType,
        sizeBytes: decoded.bytes.length,
        sha256,
        storageKey,
        status: scan.outcome,
        verification: scan.verification,
        idempotencyKey,
        scannedAt: now,
      },
      {
        type: 'claims.document.uploaded',
        subjectType: input.subjectType,
        subjectId: input.subjectId,
        memberId: subject.memberId,
        status: scan.outcome,
      },
    )
    // Identity proofs are single-document subjects: a replacement upload
    // supersedes earlier documents so only the latest stays visible.
    if (KYC_SUBJECT_TYPES.includes(input.subjectType)) {
      await documentRepository.supersedeDocumentsForSubject(
        input.subjectType,
        input.subjectId,
        created.id,
      )
    }
    return { ok: true, document: toDocumentResponse(created), replayed: false }
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      (error as { code?: number }).code === 11000
    ) {
      const byKey = await documentRepository.findDocumentByIdempotencyKey(
        principal.subject,
        idempotencyKey,
      )
      if (byKey) {
        return { ok: true, document: toDocumentResponse(byKey), replayed: true }
      }
      return { ok: false, reason: 'DUPLICATE_SUBMISSION' }
    }
    throw error
  }
}

/** * Retrieves a specific document by its ID, ensuring the principal has access to it.
 * @param principal - The principal making the request.
 * @param accessToken - The access token for authentication.
 * @param documentId - The ID of the document to retrieve.
 * @returns A promise that resolves to the PlatformDocument if found and accessible, otherwise undefined.
 */
/** * Lists the KYC documents a user uploaded at registration, for staff review.
 * Restricted to PLATFORM_ADMIN — approvers need to inspect identity proof
 * before activating a pending policyholder account.
 * @param principal - The principal making the request.
 * @param userId - The registering user's id (document.uploadedBy).
 * @returns A promise that resolves to the matching PlatformDocuments, or
 * 'FORBIDDEN' when the caller lacks the admin role.
 */
export async function listKycDocumentsForUser(
  principal: Principal,
  userId: string,
): Promise<PlatformDocument[] | 'FORBIDDEN'> {
  if (!authorizeClaims(principal, 'document:kyc-review').allowed) return 'FORBIDDEN'
  const records = await documentRepository.listDocumentsByUploader(userId, KYC_SUBJECT_TYPES)
  return records.map(toDocumentResponse)
}

/** * Checks whether the principal may read a stored document record. Staff
 * admins bypass owner-scoping so they can review KYC uploads during approval;
 * everyone else must resolve and pass the subject access check.
 */
async function canReadDocument(
  principal: Principal,
  accessToken: string,
  record: DocumentRecord,
) {
  if (authorizeClaims(principal, 'document:admin-override').allowed) return true
  const subject = await resolveSubject(principal, accessToken, record.subjectType, record.subjectId)
  if (!subject) return false
  return canAccessSubject(principal, accessToken, subject)
}

export async function getDocument(
  principal: Principal,
  accessToken: string,
  documentId: string,
): Promise<PlatformDocument | undefined> {
  const record = await documentRepository.findDocumentById(documentId)
  if (!record) return undefined
  const allowed = await canReadDocument(principal, accessToken, record)
  return allowed ? toDocumentResponse(record) : undefined
}

/** * Lists all documents associated with a specific subject, ensuring the principal has access to them.
 * @param principal - The principal making the request.
 * @param accessToken - The access token for authentication.
 * @param subjectType - The type of the subject (e.g., CLAIM, PRIOR_AUTHORIZATION, MEMBER_PROFILE).
 * @param subjectId - The ID of the subject whose documents are to be listed.
 * @returns A promise that resolves to an array of PlatformDocument if accessible, otherwise undefined.
 */
export async function listDocumentsForSubject(
  principal: Principal,
  accessToken: string,
  subjectType: DocumentSubjectType,
  subjectId: string,
): Promise<PlatformDocument[] | undefined> {
  const subject = await resolveSubject(principal, accessToken, subjectType, subjectId)
  if (!subject) return undefined
  const allowed = await canAccessSubject(principal, accessToken, subject)
  if (!allowed) return undefined
  const records = await documentRepository.listDocumentsForSubject({
    subjectType,
    subjectId,
  })
  return records.map(toDocumentResponse)
}

type DocumentContent = {
  fileName: string
  contentType: string
  bytes: Buffer
}

/** * Retrieves the content of a specific document by its ID, ensuring the principal has access to it.
 * @param principal - The principal making the request.
 * @param accessToken - The access token for authentication.
 * @param documentId - The ID of the document whose content is to be retrieved.
 * @returns A promise that resolves to the DocumentContent if found and accessible, 'QUARANTINED' if the document is quarantined, or undefined if not found or inaccessible.
 */
export async function getDocumentContent(
  principal: Principal,
  accessToken: string,
  documentId: string,
): Promise<DocumentContent | 'QUARANTINED' | undefined> {
  const record = await documentRepository.findDocumentById(documentId)
  if (!record) return undefined

  const allowed = await canReadDocument(principal, accessToken, record)
  if (!allowed) return undefined

  // FLAGGED documents remain downloadable so examiners can review the
  // flagged content; only QUARANTINED documents are blocked. The ABAC
  // document:content policy encodes the same rule.
  const contentDecision = authorizeClaims(principal, 'document:content', {
    status: record.status,
  })
  if (!contentDecision.allowed) return 'QUARANTINED'

  const bytes = await documentStore.get(record.storageKey)
  if (!bytes) return undefined
  return { fileName: record.fileName, contentType: record.contentType, bytes }
}
