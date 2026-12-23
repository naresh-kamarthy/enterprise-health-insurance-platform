import { describe, expect, it } from 'vitest'
import { registerSchema, STEPS } from './registerForm'

function validFile() {
  return new File(['pdf'], 'id.pdf', { type: 'application/pdf' })
}

function validInput(overrides: Record<string, unknown> = {}) {
  return {
    displayName: 'Test User',
    email: 'user@example.com',
    password: 'password123',
    confirmPassword: 'password123',
    dateOfBirth: '1990-01-15',
    gender: 'MALE',
    phone: '+919876543210',
    line1: '12 Main St',
    city: 'Mumbai',
    state: 'Maharashtra',
    postalCode: '400001',
    document: validFile(),
    ...overrides,
  }
}

describe('registerSchema', () => {
  it('accepts a fully valid registration', () => {
    const result = registerSchema.safeParse(validInput())
    expect(result.success).toBe(true)
  })

  it('rejects mismatched passwords', () => {
    const result = registerSchema.safeParse(validInput({ confirmPassword: 'different' }))
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues.some((i) => i.message === 'Passwords do not match')).toBe(true)
    }
  })

  it('rejects invalid dates, future DOBs and bad emails', () => {
    expect(registerSchema.safeParse(validInput({ dateOfBirth: '2025-02-30' })).success).toBe(false)
    expect(registerSchema.safeParse(validInput({ dateOfBirth: '2999-01-01' })).success).toBe(false)
    expect(registerSchema.safeParse(validInput({ email: 'not-an-email' })).success).toBe(false)
    expect(registerSchema.safeParse(validInput({ password: 'short' })).success).toBe(false)
  })

  it('rejects bad phone, address fields and invalid documents', () => {
    expect(registerSchema.safeParse(validInput({ phone: 'abc' })).success).toBe(false)
    expect(registerSchema.safeParse(validInput({ postalCode: '12' })).success).toBe(false)
    expect(registerSchema.safeParse(validInput({ city: '' })).success).toBe(false)
    expect(
      registerSchema.safeParse(validInput({ document: new File(['x'], 'x.txt', { type: 'text/plain' }) })).success,
    ).toBe(false)
    expect(
      registerSchema.safeParse(
        validInput({ document: new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.pdf', { type: 'application/pdf' }) }),
      ).success,
    ).toBe(false)
    expect(registerSchema.safeParse(validInput({ document: 'not-a-file' })).success).toBe(false)
  })
})

describe('STEPS', () => {
  it('covers all form fields across four steps', () => {
    expect(STEPS).toHaveLength(4)
    const fields = STEPS.flatMap((s) => s.fields)
    expect(fields).toContain('email')
    expect(fields).toContain('document')
    expect(new Set(fields).size).toBe(fields.length)
  })
})
