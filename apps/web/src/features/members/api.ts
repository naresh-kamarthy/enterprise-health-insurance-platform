import {
  createDependentRequestSchema,
  dependentSchema,
  dependentsResponseSchema,
  documentSchema,
  memberDirectoryResponseSchema,
  memberProfileSchema,
  updateMemberProfileRequestSchema,
  uploadDocumentRequestSchema,
  type CreateDependentRequest,
  type Dependent,
  type MemberDirectoryEntry,
  type MemberProfile,
  type PlatformDocument,
  type UpdateMemberProfileRequest,
} from '@ehim/contracts'
import { fetchAuthorizedJson } from '@/shared/lib/http'

const ACCEPTED_DOCUMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png']
const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      /* v8 ignore next -- readAsDataURL always produces a string result */
      const result = String(reader.result ?? '')
      const comma = result.indexOf(',')
      resolve(result.slice(comma + 1))
    }
    reader.onerror = () => reject(new Error('Could not read the selected file'))
    reader.readAsDataURL(file)
  })
}

export async function uploadIdentityDocument(
  memberId: string,
  file: File,
): Promise<PlatformDocument> {
  if (!ACCEPTED_DOCUMENT_TYPES.includes(file.type)) {
    throw new Error('Only PDF, JPEG, and PNG files can be uploaded')
  }
  if (file.size > MAX_DOCUMENT_BYTES) {
    throw new Error('File exceeds the 5 MB upload limit')
  }
  const contentBase64 = await fileToBase64(file)
  const body = await fetchAuthorizedJson('/api/v1/documents', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': crypto.randomUUID(),
    },
    body: JSON.stringify(
      uploadDocumentRequestSchema.parse({
        subjectType: 'MEMBER_PROFILE',
        subjectId: memberId,
        fileName: file.name,
        contentType: file.type,
        contentBase64,
      }),
    ),
  })
  return documentSchema.parse(body)
}

export async function fetchMemberProfile(): Promise<MemberProfile> {
  const body = await fetchAuthorizedJson('/api/v1/members/me')
  return memberProfileSchema.parse(body)
}

export async function updateMemberProfile(input: UpdateMemberProfileRequest): Promise<MemberProfile> {
  const parsed = updateMemberProfileRequestSchema.parse(input)
  const body = await fetchAuthorizedJson('/api/v1/members/me', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(parsed),
  })
  return memberProfileSchema.parse(body)
}

export async function fetchMemberProfileById(memberId: string): Promise<MemberProfile> {
  const body = await fetchAuthorizedJson(`/api/v1/members/${encodeURIComponent(memberId)}`)
  return memberProfileSchema.parse(body)
}

export async function fetchMemberDependentsById(memberId: string): Promise<Dependent[]> {
  const body = await fetchAuthorizedJson(
    `/api/v1/members/${encodeURIComponent(memberId)}/dependents`,
  )
  return dependentsResponseSchema.parse(body).dependents.filter(
    (dependent) => dependent.status === 'ACTIVE',
  )
}

export async function searchMembers(query: string): Promise<MemberDirectoryEntry[]> {
  const body = await fetchAuthorizedJson(
    `/api/v1/members/search?q=${encodeURIComponent(query)}`,
  )
  return memberDirectoryResponseSchema.parse(body).members
}

export async function fetchMemberDirectory(ids: string[]): Promise<MemberDirectoryEntry[]> {
  if (ids.length === 0) return []
  const body = await fetchAuthorizedJson(
    `/api/v1/members/lookup?ids=${encodeURIComponent(ids.join(','))}`,
  )
  return memberDirectoryResponseSchema.parse(body).members
}

export async function fetchDependents(): Promise<Dependent[]> {
  const body = await fetchAuthorizedJson('/api/v1/members/me/dependents')
  return dependentsResponseSchema.parse(body).dependents
}

export async function addDependent(input: CreateDependentRequest): Promise<Dependent> {
  const parsed = createDependentRequestSchema.parse(input)
  const body = await fetchAuthorizedJson('/api/v1/members/me/dependents', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(parsed),
  })
  return dependentSchema.parse(body)
}

export async function removeDependent(dependentId: string): Promise<void> {
  await fetchAuthorizedJson(`/api/v1/members/me/dependents/${encodeURIComponent(dependentId)}`, {
    method: 'DELETE',
  })
}
