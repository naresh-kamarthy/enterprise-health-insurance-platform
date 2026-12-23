import { createFieldCipher, encryptionKeyFromEnv } from '@ehim/security'
import { env } from '../config/env.ts'

export const fieldCipher = createFieldCipher(encryptionKeyFromEnv(env.FIELD_ENCRYPTION_KEY))
