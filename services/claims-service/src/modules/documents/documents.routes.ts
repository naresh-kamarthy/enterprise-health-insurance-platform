import { Router, type Response } from 'express'
import {
  documentQuerySchema,
  documentSchema,
  documentsResponseSchema,
  uploadDocumentRequestSchema,
} from '@ehim/contracts'
import { requireAuth } from '../../platform/auth.ts'
import type { AuthenticatedRequest } from '../../platform/auth.ts'
import {
  getDocument,
  getDocumentContent,
  listDocumentsForSubject,
  listKycDocumentsForUser,
  uploadDocument,
} from './documents.service.ts'

export const documentsRouter = Router()

const IDEMPOTENCY_KEY_PATTERN = /^[\w\-.:]{8,128}$/

/**
 * Sends a validation error response with a 400 status code.
 * @param response - The Express response object.
 * @param message - The validation error message to send.
 */
function validationError(response: Response, message: string) {
  response.status(400).json({ error: { code: 'VALIDATION_ERROR', message } })
}

/**
 * Sends an authentication required response with a 401 status code.
 * @param response - The Express response object.
 */
function authenticationRequired(response: Response) {
  response.status(401).json({ error: { code: 'AUTHENTICATION_REQUIRED', message: 'Authentication is required' } })
}

/**
 * Sends a not found response with a 404 status code.
 * @param response - The Express response object.
 * @param message - The not found error message to send.
 */
function notFound(response: Response, message: string) {
  response.status(404).json({ error: { code: 'NOT_FOUND', message } })
}

/** * Extracts the bearer token from the Authorization header of the request.
 * @param request - The authenticated request object.
 * @returns The extracted bearer token, or an empty string if not present.
 */
function bearerToken(request: AuthenticatedRequest) {
  const header = request.headers.authorization
  return header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : ''
}

/** * Handles document-related errors and sends appropriate HTTP responses.
 * @param response - The Express response object.
 * @param reason - The reason for the error, used to determine the response status and message.
 */
function documentError(response: Response, reason: string) {
  switch (reason) {
    case 'FORBIDDEN':
      response.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' } })
      return
    case 'UNSUPPORTED_FILE_TYPE':
      response.status(415).json({
        error: { code: 'UNSUPPORTED_FILE_TYPE', message: 'Only PDF, JPEG, and PNG uploads are accepted' },
      })
      return
    case 'FILE_TOO_LARGE':
      response.status(413).json({
        error: { code: 'FILE_TOO_LARGE', message: 'The uploaded file exceeds the maximum allowed size' },
      })
      return
    case 'FILE_CONTENT_MISMATCH':
      response.status(422).json({
        error: { code: 'FILE_CONTENT_MISMATCH', message: 'File content does not match the declared type' },
      })
      return
    case 'INVALID_FILE_CONTENT':
    case 'INVALID_SUBJECT_TYPE':
      validationError(response, 'Invalid file content')
      return
    case 'SUBJECT_NOT_FOUND':
      notFound(response, 'Document subject not found')
      return
    case 'DUPLICATE_SUBMISSION':
      response.status(409).json({
        error: { code: 'DUPLICATE_SUBMISSION', message: 'An equivalent upload already exists' },
      })
      return
    default:
      response.status(502).json({
        error: { code: 'DOWNSTREAM_UNAVAILABLE', message: 'A required service is unavailable' },
      })
      return
  }
}

/** * Handles the document upload endpoint.
 * Validates the request, checks for authentication, and processes the document upload.
 */
documentsRouter.post('/', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const idempotencyKey = request.headers['idempotency-key']
  if (typeof idempotencyKey !== 'string' || !IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)) {
    validationError(response, 'A valid Idempotency-Key header (8-128 chars) is required')
    return
  }

  const parsed = uploadDocumentRequestSchema.safeParse(request.body)
  if (!parsed.success) {
    validationError(response, 'Invalid document upload request')
    return
  }

  const result = await uploadDocument(
    request.principal,
    bearerToken(request),
    idempotencyKey,
    parsed.data,
  )

  if (!result.ok) {
    documentError(response, result.reason)
    return
  }

  response.status(result.replayed ? 200 : 201).json(documentSchema.parse(result.document))
})

/** * Handles the endpoint to list documents for a specific subject.
 * Validates the request, checks for authentication, and retrieves the list of documents.
 */
documentsRouter.get('/', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const parsed = documentQuerySchema.safeParse(request.query)
  if (!parsed.success) {
    validationError(response, 'subjectType and subjectId are required')
    return
  }

  const documents = await listDocumentsForSubject(
    request.principal,
    bearerToken(request),
    parsed.data.subjectType,
    parsed.data.subjectId,
  )
  if (!documents) {
    notFound(response, 'Subject not found')
    return
  }

  response.status(200).json(documentsResponseSchema.parse({ documents }))
})

/** * Handles the endpoint to list KYC documents uploaded by a user, for
 * PLATFORM_ADMIN review during account approval.
 */
documentsRouter.get('/uploaded-by/:userId', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const { userId } = request.params as { userId: string }
  const documents = await listKycDocumentsForUser(request.principal, userId)
  if (documents === 'FORBIDDEN') {
    response.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' } })
    return
  }

  response.status(200).json(documentsResponseSchema.parse({ documents }))
})

/** * Handles the endpoint to retrieve a specific document by its ID.
 * Validates the request, checks for authentication, and retrieves the document.
 */
documentsRouter.get('/:documentId', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const { documentId } = request.params as { documentId: string }
  const document = await getDocument(request.principal, bearerToken(request), documentId)
  if (!document) {
    notFound(response, 'Document not found')
    return
  }

  response.status(200).json(documentSchema.parse(document))
})

/** * Handles the endpoint to retrieve the content of a specific document by its ID.
 * Validates the request, checks for authentication, and retrieves the document content.
 */
documentsRouter.get('/:documentId/content', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.principal) {
    authenticationRequired(response)
    return
  }

  const { documentId } = request.params as { documentId: string }
  const content = await getDocumentContent(
    request.principal,
    bearerToken(request),
    documentId,
  )

  if (content === 'QUARANTINED') {
    response.status(403).json({
      error: { code: 'DOCUMENT_QUARANTINED', message: 'The document has not passed content scanning' },
    })
    return
  }
  if (!content) {
    notFound(response, 'Document not found')
    return
  }

  const safeName = content.fileName.replace(/[^\w.\- ]+/g, '_').slice(0, 200) || 'document'
  response.setHeader('Content-Type', content.contentType)
  response.setHeader('Content-Disposition', `attachment; filename="${safeName}"`)
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.status(200).send(content.bytes)
})
