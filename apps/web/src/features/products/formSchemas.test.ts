import { describe, expect, it } from 'vitest'
import {
  EMPTY_PRODUCT_FORM,
  EMPTY_VERSION_FORM,
  productFormSchema,
  versionFormSchema,
} from './formSchemas'

const futureDate = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
const pastDate = '2020-01-01'

function validProduct(overrides: Record<string, unknown> = {}) {
  return {
    code: 'FAM_HEALTH',
    name: 'Family Health',
    description: '',
    coverageType: 'FAMILY_FLOATER',
    sumInsured: '500000',
    deductible: '0',
    status: 'ACTIVE',
    ...overrides,
  }
}

function validVersion(overrides: Record<string, unknown> = {}) {
  return {
    effectiveFrom: futureDate,
    copayPercent: '10',
    waitingDays: '30',
    basePremiumRupees: '6500',
    minEntryAge: '18',
    maxEntryAge: '65',
    maxChildAge: '25',
    gstPercent: '18',
    floaterDiscountPercent: '10',
    ageBands: [],
    dependentLoadings: [],
    ...overrides,
  }
}

describe('productFormSchema', () => {
  it('accepts valid input and rejects bad numeric/code fields', () => {
    expect(productFormSchema.safeParse(validProduct()).success).toBe(true)
    expect(productFormSchema.safeParse(validProduct({ sumInsured: 'abc' })).success).toBe(false)
    expect(productFormSchema.safeParse(validProduct({ sumInsured: '-1' })).success).toBe(false)
    expect(productFormSchema.safeParse(validProduct({ deductible: 'x' })).success).toBe(false)
    expect(productFormSchema.safeParse(validProduct({ name: '' })).success).toBe(false)
    expect(productFormSchema.safeParse(validProduct({ code: 'bad code!' })).success).toBe(false)
  })
})

describe('versionFormSchema', () => {
  it('accepts valid input', () => {
    expect(versionFormSchema.safeParse(validVersion()).success).toBe(true)
  })

  it('rejects past/invalid effective dates', () => {
    expect(versionFormSchema.safeParse(validVersion({ effectiveFrom: pastDate })).success).toBe(false)
    expect(versionFormSchema.safeParse(validVersion({ effectiveFrom: '2025-02-30' })).success).toBe(false)
    expect(versionFormSchema.safeParse(validVersion({ effectiveFrom: '' })).success).toBe(false)
  })

  it('enforces numeric bounds on premium, ages, percents and waiting days', () => {
    expect(versionFormSchema.safeParse(validVersion({ basePremiumRupees: '0.001' })).success).toBe(false)
    expect(versionFormSchema.safeParse(validVersion({ basePremiumRupees: 'abc' })).success).toBe(false)
    expect(versionFormSchema.safeParse(validVersion({ minEntryAge: '121' })).success).toBe(false)
    expect(versionFormSchema.safeParse(validVersion({ maxEntryAge: '18.5' })).success).toBe(false)
    expect(versionFormSchema.safeParse(validVersion({ copayPercent: '101' })).success).toBe(false)
    expect(versionFormSchema.safeParse(validVersion({ waitingDays: '3651' })).success).toBe(false)
    expect(versionFormSchema.safeParse(validVersion({ maxChildAge: '121' })).success).toBe(false)
    expect(versionFormSchema.safeParse(validVersion({ maxChildAge: '' })).success).toBe(true)
  })

  it('superRefine catches inverted age ranges', () => {
    expect(
      versionFormSchema.safeParse(validVersion({ minEntryAge: '65', maxEntryAge: '18' })).success,
    ).toBe(false)
    expect(
      versionFormSchema.safeParse(
        validVersion({
          ageBands: [{ minAge: '60', maxAge: '18', loadingPercent: '10' }],
        }),
      ).success,
    ).toBe(false)
    expect(
      versionFormSchema.safeParse(
        validVersion({
          ageBands: [{ minAge: '18', maxAge: '60', loadingPercent: '10' }],
        }),
      ).success,
    ).toBe(true)
  })

  it('validates age band and dependent loading arrays', () => {
    expect(
      versionFormSchema.safeParse(
        validVersion({
          ageBands: Array.from({ length: 21 }, () => ({
            minAge: '0',
            maxAge: '10',
            loadingPercent: '0',
          })),
        }),
      ).success,
    ).toBe(false)
    expect(
      versionFormSchema.safeParse(
        validVersion({
          dependentLoadings: [{ relationship: 'SPOUSE', loadingPercent: '50' }],
        }),
      ).success,
    ).toBe(true)
    expect(
      versionFormSchema.safeParse(
        validVersion({
          dependentLoadings: [{ relationship: 'NOPE', loadingPercent: '50' }],
        }),
      ).success,
    ).toBe(false)
  })
})

describe('empty form defaults', () => {
  it('provides usable defaults', () => {
    expect(EMPTY_PRODUCT_FORM.status).toBe('ACTIVE')
    expect(EMPTY_VERSION_FORM.ageBands).toEqual([])
    expect(EMPTY_VERSION_FORM.effectiveFrom).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})
