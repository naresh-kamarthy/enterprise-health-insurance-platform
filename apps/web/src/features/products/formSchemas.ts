import {
  dependentRelationshipSchema,
  productCodeSchema,
  productCoverageTypeSchema,
  productStatusSchema,
} from '@ehim/contracts'
import { z } from 'zod'
import { isValidDate } from '@/shared/components/formUtils'

const positiveNumberInput = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .refine((value) => Number.isFinite(Number(value)) && Number(value) > 0, `${label} must be a positive number`)

export const productFormSchema = z.object({
  code: productCodeSchema,
  name: z.string().trim().min(1, 'Plan name is required').max(200, 'Name is too long'),
  description: z.string().trim().max(2000, 'Description is too long'),
  coverageType: productCoverageTypeSchema,
  sumInsured: positiveNumberInput('Sum insured'),
  deductible: z
    .string()
    .trim()
    .refine(
      (value) => value === '' || (Number.isFinite(Number(value)) && Number(value) >= 0),
      'Deductible must be zero or a positive number',
    ),
  status: productStatusSchema,
})

export type ProductFormValues = z.infer<typeof productFormSchema>

const isNotPastDate = (value: string) => {
  const today = new Date().toISOString().slice(0, 10)
  return value >= today
}

const intField = (label: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .refine(
      (value) => Number.isInteger(Number(value)) && Number(value) >= 0 && Number(value) <= max,
      `${label} must be a whole number between 0 and ${max}`,
    )

const percentField = (label: string, max = 100) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .refine(
      (value) => Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= max,
      `${label} must be between 0 and ${max}%`,
    )

export const versionFormSchema = z
  .object({
    effectiveFrom: z
      .string()
      .min(1, 'Effective date is required')
      .refine(isValidDate, 'Enter a valid date')
      .refine(isNotPastDate, 'Effective date cannot be in the past'),
    copayPercent: percentField('Copay'),
    waitingDays: z
      .string()
      .trim()
      .min(1, 'Waiting period is required')
      .refine(
        (value) => Number.isInteger(Number(value)) && Number(value) >= 0 && Number(value) <= 3650,
        'Waiting period must be a whole number of days (0-3650)',
      ),
    basePremiumRupees: positiveNumberInput('Base premium').refine(
      (value) => Number(value) >= 0.01,
      'Base premium must be at least ₹0.01',
    ),
    minEntryAge: intField('Min entry age', 120),
    maxEntryAge: intField('Max entry age', 120),
    maxChildAge: z
      .string()
      .trim()
      .refine(
        (value) =>
          value === '' ||
          (Number.isInteger(Number(value)) && Number(value) >= 0 && Number(value) <= 120),
        'Max child age must be a whole number between 0 and 120, or blank',
      ),
    gstPercent: percentField('GST'),
    floaterDiscountPercent: percentField('Floater discount'),
    ageBands: z
      .array(
        z.object({
          minAge: intField('Band min age', 120),
          maxAge: intField('Band max age', 120),
          loadingPercent: percentField('Age loading', 1000),
        }),
      )
      .max(20, 'At most 20 age bands'),
    dependentLoadings: z
      .array(
        z.object({
          relationship: dependentRelationshipSchema,
          loadingPercent: percentField('Dependent loading', 1000),
        }),
      )
      .max(10, 'At most 10 dependent loadings'),
  })
  .superRefine((values, ctx) => {
    if (
      values.minEntryAge !== '' &&
      values.maxEntryAge !== '' &&
      Number(values.minEntryAge) > Number(values.maxEntryAge)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['maxEntryAge'],
        message: 'Max entry age must be greater than or equal to min entry age',
      })
    }
    values.ageBands.forEach((band, index) => {
      if (band.minAge !== '' && band.maxAge !== '' && Number(band.minAge) > Number(band.maxAge)) {
        ctx.addIssue({
          code: 'custom',
          path: ['ageBands', index, 'maxAge'],
          message: 'Band max age must be greater than or equal to min age',
        })
      }
    })
  })

export type VersionFormValues = z.infer<typeof versionFormSchema>

export const EMPTY_PRODUCT_FORM: ProductFormValues = {
  code: '',
  name: '',
  description: '',
  coverageType: 'FAMILY_FLOATER',
  sumInsured: '500000',
  deductible: '0',
  status: 'ACTIVE',
}

export const EMPTY_VERSION_FORM: VersionFormValues = {
  effectiveFrom: new Date().toISOString().slice(0, 10),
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
}
