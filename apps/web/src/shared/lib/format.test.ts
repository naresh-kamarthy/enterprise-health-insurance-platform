import { describe, expect, it } from 'vitest'
import {
  coverageTypeLabel,
  formatDateIN,
  formatDateTimeIN,
  formatINR,
  formatINRFromPaise,
  providerTypeLabel,
} from './format'

describe('format helpers', () => {
  it('maps coverage and provider types to labels', () => {
    expect(coverageTypeLabel('INDIVIDUAL')).toBe('Individual')
    expect(coverageTypeLabel('FAMILY_FLOATER')).toBe('Family floater')
    expect(providerTypeLabel('HOSPITAL')).toBe('Hospital')
    expect(providerTypeLabel('CLINIC')).toBe('Clinic')
    expect(providerTypeLabel('DIAGNOSTIC_CENTER')).toBe('Diagnostic center')
    expect(providerTypeLabel('PHARMACY')).toBe('Pharmacy')
    expect(providerTypeLabel('OTHER')).toBe('Other')
  })

  it('formats INR amounts from paise and whole rupees', () => {
    expect(formatINRFromPaise(194700)).toContain('1,947')
    expect(formatINRFromPaise(50)).toContain('0.50')
    expect(formatINR(500000)).toContain('5,00,000')
  })

  it('formats dates in the en-IN locale', () => {
    expect(formatDateIN('2026-03-15')).toMatch(/15/)
    expect(formatDateIN('2026-03-15')).toMatch(/2026|Mar/)
    expect(formatDateTimeIN('2026-01-01T10:30:00Z')).toBeTruthy()
  })
})
