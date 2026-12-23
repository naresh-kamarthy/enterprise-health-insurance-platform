import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto'

const VERSION = 'ehim-enc-v1'
const RANDOM_MODE = 'random'
const DETERMINISTIC_MODE = 'deterministic'

export type FieldEncryptionMode = 'random' | 'deterministic'

export type EncryptedValue = {
  version: 1
  algorithm: 'AES-256-GCM'
  ciphertext: string
  iv: string
  authTag: string
}

export type DeterministicLookup = {
  algorithm: 'HMAC-SHA-256'
  value: string
}

export type FieldCipher = {
  encrypt(value: unknown, mode?: FieldEncryptionMode): string
  decrypt(value: string): unknown
  deterministicLookup(value: unknown, context: string): string
  isEncrypted(value: unknown): value is string
}

/**
 * Creates a field-level cipher for PII persisted in MongoDB.
 *
 * `encrypt` produces self-describing `ehim-enc-v1:<base64url>` ciphertext
 * (AES-256-GCM, random IV). `decrypt` returns non-encrypted input unchanged
 * so documents written before encryption was enabled keep working.
 * `deterministicLookup` derives an HMAC-SHA-256 equality token for indexed
 * lookups on normalized values (e.g. emails) without storing plaintext.
 */
export function createFieldCipher(masterKey: string | Buffer): FieldCipher {
  const master = typeof masterKey === 'string' ? Buffer.from(masterKey, 'hex') : Buffer.from(masterKey)
  if (master.length !== 32) throw new Error('Field encryption key must contain 32 bytes')

  const encryptionKey = Buffer.from(
    hkdfSync('sha256', master, 'ehim-field-encryption', 'AES-256-GCM', 32),
  )
  const lookupKey = Buffer.from(
    hkdfSync('sha256', master, 'ehim-field-lookup', 'HMAC-SHA-256', 32),
  )

  function encrypt(value: unknown, mode: FieldEncryptionMode = RANDOM_MODE): string {
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', encryptionKey, iv)
    const plaintext = canonicalize({ mode, value })
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
    const payload = Buffer.concat([iv, cipher.getAuthTag(), encrypted])
    return `${VERSION}:${payload.toString('base64url')}`
  }

  function decrypt(value: string): unknown {
    if (!isEncrypted(value)) return value
    const encoded = value.slice(VERSION.length + 1)
    const payload = Buffer.from(encoded, 'base64url')
    if (payload.length <= 28) throw new Error('Invalid encrypted field payload')
    const iv = payload.subarray(0, 12)
    const authTag = payload.subarray(12, 28)
    const ciphertext = payload.subarray(28)
    const decipher = createDecipheriv('aes-256-gcm', encryptionKey, iv)
    decipher.setAuthTag(authTag)
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
    const parsed = JSON.parse(plaintext) as { mode?: string; value?: unknown }
    if (parsed.mode !== RANDOM_MODE && parsed.mode !== DETERMINISTIC_MODE) {
      throw new Error('Invalid encrypted field mode')
    }
    return parsed.value
  }

  function deterministicLookup(value: unknown, context: string): string {
    const normalized = normalizeLookupValue(value)
    return createHmac('sha256', lookupKey).update(`${context}\0${normalized}`).digest('hex')
  }

  function isEncrypted(value: unknown): value is string {
    if (typeof value !== 'string' || !value.startsWith(`${VERSION}:`)) return false
    try {
      const payload = Buffer.from(value.slice(VERSION.length + 1), 'base64url')
      return payload.length > 28
    } catch {
      return false
    }
  }

  return { encrypt, decrypt, deterministicLookup, isEncrypted }
}

function normalizeLookupValue(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value.trim().toLocaleLowerCase('en-IN')
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return canonicalize(value)
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, child]) => [key, sortValue(child)]),
    )
  }
  return value
}

function canonicalize(value: unknown): string {
  return JSON.stringify(sortValue(value))
}

/**
 * Loads the 32-byte field-encryption master key from an environment variable.
 * Accepts a 64-character hex string or a 32-byte secret.
 */
export function encryptionKeyFromEnv(
  value: string | undefined,
  variableName = 'FIELD_ENCRYPTION_KEY',
): Buffer {
  if (!value) throw new Error(`${variableName} is required`)
  const key = /^[a-f0-9]{64}$/i.test(value) ? Buffer.from(value, 'hex') : Buffer.from(value, 'utf8')
  if (key.length !== 32) throw new Error(`${variableName} must be a 64-character hex key or 32-byte secret`)
  return key
}

export function safeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left)
  const rightBuffer = Buffer.from(right)
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer)
}
