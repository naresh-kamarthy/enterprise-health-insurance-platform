import { describe, expect, it } from 'vitest'
import type { HealthPlanProduct } from '@ehim/contracts'
import { productLabel } from './coverageShared'

describe('productLabel', () => {
  it('returns name and code when the product is known', () => {
    const product = { name: 'Gold Health', code: 'GLD' } as HealthPlanProduct
    expect(productLabel(product, 'prod_x')).toBe('Gold Health (GLD)')
  })

  it('falls back to the id when the product is unknown', () => {
    expect(productLabel(undefined, 'prod_x')).toBe('prod_x')
  })
})
