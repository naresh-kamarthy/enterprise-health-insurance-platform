import { describe, expect, it } from 'vitest'
import { createFieldCipher, encryptionKeyFromEnv } from './index.ts'

const key = Buffer.alloc(32, 7)

describe('field cipher', () => {
  it('round-trips nested values with randomized ciphertext', () => {
    const cipher = createFieldCipher(key)
    const value = { address: { city: 'Pune', lines: ['A', 'B'] }, phone: '+919999999999' }
    const first = cipher.encrypt(value)
    const second = cipher.encrypt(value)
    expect(first).not.toBe(second)
    expect(cipher.isEncrypted(first)).toBe(true)
    expect(cipher.decrypt(first)).toEqual(value)
  })

  it('supports deterministic lookups without exposing plaintext', () => {
    const cipher = createFieldCipher(key)
    const lookup = cipher.deterministicLookup('User@Example.com ', 'identity:user:email')
    expect(lookup).toMatch(/^[a-f0-9]{64}$/)
    expect(lookup).toBe(cipher.deterministicLookup('user@example.com', 'identity:user:email'))
    expect(lookup).not.toBe(cipher.deterministicLookup('user@example.com', 'identity:user:phone'))
    expect(lookup).not.toContain('example.com')
  })

  it('rejects malformed ciphertext', () => {
    const cipher = createFieldCipher(key)
    expect(() => cipher.decrypt(`ehim-enc-v1:${'A'.repeat(80)}`)).toThrow()
  })

  it('validates key material', () => {
    expect(() => encryptionKeyFromEnv('too-short')).toThrow('32-byte secret')
    expect(encryptionKeyFromEnv('11'.repeat(32))).toHaveLength(32)
  })
})
