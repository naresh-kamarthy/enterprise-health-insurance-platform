/**
 * Common validation utilities and form helpers.
 */

import type { KeyboardEvent } from 'react'
import { z } from 'zod'

/**
 * Validates that a string is a real calendar date in YYYY-MM-DD format.
 * Matches the backend `z.iso.date()` contract checks (rejects e.g. 2025-02-30).
 */
export function isValidDate(dateStr: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return false
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

/** Today's date as YYYY-MM-DD in local time (safe for <input type="date"> max). */
function todayIsoDate(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

/** True when value is a valid YYYY-MM-DD date strictly after today. */
export function isFutureDate(value: string): boolean {
  return isValidDate(value) && value > todayIsoDate()
}

/**
 * Validates that a string is a valid INR amount (positive number).
 */
function isValidINR(amountStr: string): boolean {
  const num = Number(amountStr)
  return Number.isFinite(num) && num > 0
}

/**
 * Validates procedure codes input (comma-separated, trimmed, non-empty).
 */
export function parseProcedureCodes(input: string): string[] {
  return input
    .split(',')
    .map((code) => code.trim())
    .filter(Boolean)
}

/**
 * onKeyDown handler for numeric fields that must stay non-negative:
 * blocks '-', '+', 'e'/'E' so negatives and exponents can't be typed.
 * Pass { integer: true } to also block the decimal point.
 * The field's validation schema remains the final guard for pasted values.
 */
export function numberFieldKeyDown(options?: { integer?: boolean }) {
  return (event: KeyboardEvent<HTMLInputElement>) => {
    if (
      ['-', '+', 'e', 'E'].includes(event.key) ||
      (options?.integer === true && event.key === '.')
    ) {
      event.preventDefault()
    }
  }
}

const PHONE_EDITING_KEYS = new Set([
  'Backspace',
  'Delete',
  'Tab',
  'Escape',
  'Enter',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
])

/**
 * onKeyDown handler for phone fields: allows digits and an optional leading
 * '+' (country code) plus editing/navigation keys; blocks letters and other
 * symbols. Pasted content is checked by `isValidPhoneNumber` in the schema.
 */
export function phoneFieldKeyDown(event: KeyboardEvent<HTMLInputElement>) {
  if (/^[0-9+]$/.test(event.key) || PHONE_EDITING_KEYS.has(event.key)) return
  if (event.ctrlKey || event.metaKey) return
  event.preventDefault()
}

/** Phone numbers are digits with an optional leading '+', 5-20 chars total. */
export function isValidPhoneNumber(value: string): boolean {
  return value === '' || /^\+?\d{5,20}$/.test(value)
}

/**
 * Common form validation rules.
 */
export const VALIDATION_RULES = {
  required: (value: string) => value.trim().length > 0,
  date: isValidDate,
  inr: isValidINR,
  email: (value: string) => z.email().safeParse(value).success,
  minLength: (min: number) => (value: string) => value.length >= min,
  maxLength: (max: number) => (value: string) => value.length <= max,
} as const
