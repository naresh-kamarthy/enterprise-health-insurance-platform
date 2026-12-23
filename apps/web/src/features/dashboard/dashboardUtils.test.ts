import { describe, expect, it } from 'vitest'
import { attentionRank, pendingValue, pickGridCols } from './dashboardUtils'

describe('pendingValue', () => {
  it('returns a dash while pending and the value otherwise', () => {
    expect(pendingValue(true, '42')).toBe('—')
    expect(pendingValue(false, '42')).toBe('42')
  })
})

describe('pickGridCols', () => {
  it('picks the column count with the least wasted cells', () => {
    expect(pickGridCols(1)).toBe(2)
    expect(pickGridCols(4)).toBe(4)
    expect(pickGridCols(5)).toBe(3)
    expect(pickGridCols(7)).toBe(4)
    expect(pickGridCols(8)).toBe(4)
    expect(pickGridCols(9)).toBe(3)
  })
})

describe('attentionRank', () => {
  it('ranks failed statuses highest, routine work middle, rest lowest', () => {
    for (const s of ['FAILED', 'REJECTED', 'DENIED', 'SUSPENDED']) {
      expect(attentionRank(s)).toBe(0)
    }
    for (const s of ['OPEN', 'PENDING', 'SUBMITTED', 'UNDER_REVIEW', 'IN_REVIEW', 'IN_PROGRESS', 'FINDINGS_RECORDED', 'REQUESTED', 'PROCESSING', 'QUOTED', 'ACCRUED', 'PARTIALLY_APPROVED', 'DRAFT']) {
      expect(attentionRank(s)).toBe(1)
    }
    expect(attentionRank('APPROVED')).toBe(2)
    expect(attentionRank('anything-else')).toBe(2)
    expect(attentionRank('failed')).toBe(0)
  })
})
