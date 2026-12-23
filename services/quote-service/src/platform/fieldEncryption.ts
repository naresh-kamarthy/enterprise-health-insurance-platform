import { createFieldCipher, encryptionKeyFromEnv } from '@ehim/security'
import type { QuoteCoveredMember } from '@ehim/contracts'
import type { UnderwritingStatusHistoryEntry } from '../modules/underwriting/underwriting.types.ts'
import { env } from '../config/env.ts'

// Field-level AES-256-GCM encryption for PII persisted in MongoDB. Only
// sensitive string fields are encrypted; IDs, statuses, and other queryable
// columns stay plaintext so existing queries and indexes keep working.
export const fieldCipher = createFieldCipher(encryptionKeyFromEnv(env.FIELD_ENCRYPTION_KEY))

export function encryptOptionalField(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null
  return fieldCipher.encrypt(value)
}

export function decryptOptionalField(value: unknown): string | null {
  if (value === null || value === undefined) return null
  const plain = fieldCipher.isEncrypted(value) ? fieldCipher.decrypt(value) : value
  return typeof plain === 'string' ? plain : null
}

// Covered members carry member names and dates of birth — encrypt both inside
// the nested array while leaving memberRef/relationship/age/premium readable.
export function encryptQuoteMembers(members: QuoteCoveredMember[]): QuoteCoveredMember[] {
  return members.map((member) => ({
    ...member,
    fullName: fieldCipher.encrypt(member.fullName),
    dateOfBirth: fieldCipher.encrypt(member.dateOfBirth),
  }))
}

export function decryptQuoteMembers(members: QuoteCoveredMember[]): QuoteCoveredMember[] {
  return members.map((member) => ({
    ...member,
    fullName: decryptOptionalField(member.fullName) ?? '',
    dateOfBirth: decryptOptionalField(member.dateOfBirth) ?? '',
  }))
}

// Status-history entries embed actor names and free-text notes.
export function encryptStatusHistoryEntry(
  entry: UnderwritingStatusHistoryEntry,
): UnderwritingStatusHistoryEntry {
  return {
    ...entry,
    changedByName: encryptOptionalField(entry.changedByName),
    note: encryptOptionalField(entry.note),
  }
}

export function decryptStatusHistoryEntry(
  entry: UnderwritingStatusHistoryEntry,
): UnderwritingStatusHistoryEntry {
  return {
    ...entry,
    changedByName: decryptOptionalField(entry.changedByName),
    note: decryptOptionalField(entry.note),
  }
}
