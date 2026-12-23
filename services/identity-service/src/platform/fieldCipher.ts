import { createFieldCipher, encryptionKeyFromEnv } from '@ehim/security'
import { env } from '../config/env.ts'

// Shared field-level cipher for PII stored in MongoDB. Values are AES-256-GCM
// ciphertext strings (`ehim-enc-v1:...`); `deterministicLookup` produces the
// HMAC equality tokens used for indexed lookups on encrypted fields.
export const fieldCipher = createFieldCipher(encryptionKeyFromEnv(env.FIELD_ENCRYPTION_KEY))
