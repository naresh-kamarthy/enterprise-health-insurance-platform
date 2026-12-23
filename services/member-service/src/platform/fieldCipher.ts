import { createFieldCipher, encryptionKeyFromEnv } from '@ehim/security'
import { env } from '../config/env.ts'

// Shared field-level cipher for member PII stored in MongoDB. Values are
// AES-256-GCM ciphertext strings (`ehim-enc-v1:...`); non-encrypted legacy
// values pass through `decrypt` unchanged.
export const fieldCipher = createFieldCipher(encryptionKeyFromEnv(env.FIELD_ENCRYPTION_KEY))
