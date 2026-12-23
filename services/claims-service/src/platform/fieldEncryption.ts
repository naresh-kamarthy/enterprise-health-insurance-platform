import {
  createFieldCipher,
  encryptionKeyFromEnv,
  type FieldCipher,
} from '@ehim/security'
import { env } from '../config/env.ts'

const fieldCipher: FieldCipher = createFieldCipher(
  encryptionKeyFromEnv(env.FIELD_ENCRYPTION_KEY),
)

export function encryptField<T>(value: T): string {
  return fieldCipher.encrypt(value)
}

export function encryptOptionalField<T>(value: T | null | undefined): string | null {
  return value == null ? null : fieldCipher.encrypt(value)
}

export function decryptField<T>(value: unknown): T {
  return (fieldCipher.isEncrypted(value) ? fieldCipher.decrypt(value) : value) as T
}

export function decryptOptionalField<T>(value: unknown): T | null {
  if (value == null) return null
  return decryptField<T>(value)
}
