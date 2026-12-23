import { z } from 'zod'
import {
  adminCreateUserRequestSchema,
  adminRejectUserRequestSchema,
  adminUsersResponseSchema,
  documentsResponseSchema,
  type AdminCreateUserRequest,
  type AdminUser,
  type PlatformDocument,
} from '@ehim/contracts'
import { fetchAuthorizedBlob, fetchAuthorizedJson } from '@/shared/lib/http'

const auditEventSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  subject: z.string().nullable(),
  occurredAt: z.string().min(1),
  metadata: z.record(z.string(), z.unknown()),
})

const auditEventsResponseSchema = z.object({
  events: z.array(auditEventSchema),
})

const adminPingSchema = z.object({
  status: z.literal('ok'),
})

type AuditEventItem = z.infer<typeof auditEventSchema>

export async function fetchAuditEvents(): Promise<AuditEventItem[]> {
  const body = await fetchAuthorizedJson('/api/v1/admin/audit-events')
  return auditEventsResponseSchema.parse(body).events
}

export async function fetchAdminPing(): Promise<{ status: 'ok' }> {
  const body = await fetchAuthorizedJson('/api/v1/admin/ping')
  return adminPingSchema.parse(body)
}

export async function fetchAdminUsers(): Promise<AdminUser[]> {
  const body = await fetchAuthorizedJson('/api/v1/admin/users')
  return adminUsersResponseSchema.parse(body).users
}

export async function provisionAdminUser(input: AdminCreateUserRequest): Promise<AdminUser> {
  const parsed = adminCreateUserRequestSchema.parse(input)
  const body = await fetchAuthorizedJson('/api/v1/admin/users', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(parsed),
  })
  return (body as { user: AdminUser }).user
}

export async function approveAdminUser(userId: string): Promise<void> {
  await fetchAuthorizedJson(`/api/v1/admin/users/${encodeURIComponent(userId)}/approve`, {
    method: 'POST',
  })
}

export async function rejectAdminUser(userId: string, reason?: string): Promise<void> {
  await fetchAuthorizedJson(`/api/v1/admin/users/${encodeURIComponent(userId)}/reject`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(adminRejectUserRequestSchema.parse(reason ? { reason } : {})),
  })
}

export async function fetchUserKycDocuments(userId: string): Promise<PlatformDocument[]> {
  const body = await fetchAuthorizedJson(
    `/api/v1/documents/uploaded-by/${encodeURIComponent(userId)}`,
  )
  return documentsResponseSchema.parse(body).documents
}

export async function fetchDocumentContent(documentId: string): Promise<Blob> {
  return fetchAuthorizedBlob(`/api/v1/documents/${encodeURIComponent(documentId)}/content`)
}
