import { describe, expect, it, vi } from 'vitest'
import {
  isFutureDate,
  isValidDate,
  isValidPhoneNumber,
  numberFieldKeyDown,
  parseProcedureCodes,
  phoneFieldKeyDown,
  VALIDATION_RULES,
} from './formUtils'

function keyEvent(key: string, init?: { ctrlKey?: boolean; metaKey?: boolean }) {
  return {
    key,
    ctrlKey: init?.ctrlKey ?? false,
    metaKey: init?.metaKey ?? false,
    preventDefault: vi.fn(),
  } as never
}

describe('isValidDate', () => {
  it('accepts real calendar dates and rejects invalid ones', () => {
    expect(isValidDate('2026-02-28')).toBe(true)
    expect(isValidDate('2024-02-29')).toBe(true)
    expect(isValidDate('2025-02-29')).toBe(false)
    expect(isValidDate('2025-02-30')).toBe(false)
    expect(isValidDate('2025-13-01')).toBe(false)
    expect(isValidDate('2025-00-10')).toBe(false)
    expect(isValidDate('2025-01-00')).toBe(false)
    expect(isValidDate('15-01-2025')).toBe(false)
    expect(isValidDate('2025-1-5')).toBe(false)
    expect(isValidDate('')).toBe(false)
  })
})

describe('isFutureDate', () => {
  it('is true only for valid dates after today', () => {
    expect(isFutureDate('2999-12-31')).toBe(true)
    expect(isFutureDate('2000-01-01')).toBe(false)
    expect(isFutureDate('not-a-date')).toBe(false)
  })
})

describe('parseProcedureCodes', () => {
  it('splits, trims and drops empties', () => {
    expect(parseProcedureCodes(' A , ,B,, ')).toEqual(['A', 'B'])
    expect(parseProcedureCodes('')).toEqual([])
  })
})

describe('numberFieldKeyDown', () => {
  it('blocks signs, exponent and optionally the decimal point', () => {
    const handler = numberFieldKeyDown()
    for (const key of ['-', '+', 'e', 'E']) {
      const ev = keyEvent(key)
      handler(ev)
      expect((ev as { preventDefault: ReturnType<typeof vi.fn> }).preventDefault).toHaveBeenCalled()
    }
    const dot = keyEvent('.')
    handler(dot)
    expect((dot as { preventDefault: ReturnType<typeof vi.fn> }).preventDefault).not.toHaveBeenCalled()

    const intHandler = numberFieldKeyDown({ integer: true })
    const dotInt = keyEvent('.')
    intHandler(dotInt)
    expect((dotInt as { preventDefault: ReturnType<typeof vi.fn> }).preventDefault).toHaveBeenCalled()

    const digit = keyEvent('5')
    handler(digit)
    expect((digit as { preventDefault: ReturnType<typeof vi.fn> }).preventDefault).not.toHaveBeenCalled()
  })
})

describe('phoneFieldKeyDown', () => {
  it('allows digits, leading + and editing keys; blocks letters', () => {
    for (const key of ['5', '+', 'Backspace', 'Delete', 'Tab', 'ArrowLeft', 'Home']) {
      const ev = keyEvent(key)
      phoneFieldKeyDown(ev)
      expect((ev as { preventDefault: ReturnType<typeof vi.fn> }).preventDefault).not.toHaveBeenCalled()
    }
    for (const key of ['a', '-', '.', '/']) {
      const ev = keyEvent(key)
      phoneFieldKeyDown(ev)
      expect((ev as { preventDefault: ReturnType<typeof vi.fn> }).preventDefault).toHaveBeenCalled()
    }
    const ctrl = keyEvent('a', { ctrlKey: true })
    phoneFieldKeyDown(ctrl)
    expect((ctrl as { preventDefault: ReturnType<typeof vi.fn> }).preventDefault).not.toHaveBeenCalled()
  })
})

describe('isValidPhoneNumber', () => {
  it('accepts empty, digits with optional leading +, rejects letters', () => {
    expect(isValidPhoneNumber('')).toBe(true)
    expect(isValidPhoneNumber('+919876543210')).toBe(true)
    expect(isValidPhoneNumber('9876543210')).toBe(true)
    expect(isValidPhoneNumber('1234')).toBe(false)
    expect(isValidPhoneNumber('98765abcde')).toBe(false)
    expect(isValidPhoneNumber('+91 98765 43210')).toBe(false)
  })
})

describe('VALIDATION_RULES', () => {
  it('covers required, date, inr, email, minLength and maxLength', () => {
    expect(VALIDATION_RULES.required('  x ')).toBe(true)
    expect(VALIDATION_RULES.required('   ')).toBe(false)
    expect(VALIDATION_RULES.date('2026-01-15')).toBe(true)
    expect(VALIDATION_RULES.date('15/01/2026')).toBe(false)
    expect(VALIDATION_RULES.inr('100')).toBe(true)
    expect(VALIDATION_RULES.inr('0')).toBe(false)
    expect(VALIDATION_RULES.inr('-5')).toBe(false)
    expect(VALIDATION_RULES.inr('abc')).toBe(false)
    expect(VALIDATION_RULES.email('a@b.co')).toBe(true)
    expect(VALIDATION_RULES.email('not-an-email')).toBe(false)
    expect(VALIDATION_RULES.minLength(3)('abc')).toBe(true)
    expect(VALIDATION_RULES.minLength(3)('ab')).toBe(false)
    expect(VALIDATION_RULES.maxLength(3)('abc')).toBe(true)
    expect(VALIDATION_RULES.maxLength(3)('abcd')).toBe(false)
  })
})
