import { describe, expect, it } from 'vitest'
import {
  closeFormSchema,
  findingFormSchema,
  recommendationFormSchema,
} from './investigationSchemas'

describe('findingFormSchema', () => {
  it('requires a note of 3-1000 chars and an optional bounded signalId', () => {
    expect(findingFormSchema.safeParse({ note: 'ab', signalId: '' }).success).toBe(false)
    expect(findingFormSchema.safeParse({ note: 'valid note', signalId: '' }).success).toBe(true)
    expect(findingFormSchema.safeParse({ note: 'valid note' }).success).toBe(false)
    expect(
      findingFormSchema.safeParse({ note: 'x'.repeat(1001), signalId: '' }).success,
    ).toBe(false)
    expect(
      findingFormSchema.safeParse({ note: 'ok', signalId: 's'.repeat(101) }).success,
    ).toBe(false)
  })
})

describe('recommendationFormSchema', () => {
  it('requires a valid recommendation and bounded note', () => {
    expect(recommendationFormSchema.safeParse({ recommendation: 'ESCALATE', note: '' }).success).toBe(true)
    expect(recommendationFormSchema.safeParse({ recommendation: 'NOPE', note: '' }).success).toBe(false)
    expect(
      recommendationFormSchema.safeParse({ recommendation: 'CLEARED', note: 'x'.repeat(501) }).success,
    ).toBe(false)
  })
})

describe('closeFormSchema', () => {
  it('requires a valid outcome and bounded note', () => {
    expect(closeFormSchema.safeParse({ outcome: 'CLEARED', note: '' }).success).toBe(true)
    expect(closeFormSchema.safeParse({ outcome: 'MAYBE', note: '' }).success).toBe(false)
  })
})
