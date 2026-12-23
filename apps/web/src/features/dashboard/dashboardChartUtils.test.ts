import { describe, expect, it } from 'vitest'
import { bucketDatesByMonth, bucketDatesByMonthSeries, countByStatus } from './dashboardChartUtils'

describe('countByStatus', () => {
  it('counts statuses, sorts descending and rolls extras into Other', () => {
    const items = [
      { status: 'ACTIVE' },
      { status: 'ACTIVE' },
      { status: 'PENDING' },
      { status: 'S1' },
      { status: 'S2' },
      { status: 'S3' },
      { status: 'S4' },
      { status: 'S5' },
      { status: 'S6' },
      { status: 'S7' },
    ]
    const slices = countByStatus(items, 6)
    expect(slices[0]).toMatchObject({ name: 'ACTIVE', value: 2 })
    const other = slices.find((s) => s.name === 'Other')
    expect(other?.value).toBe(3)
    expect(slices.length).toBe(7)
  })

  it('assigns known colors and falls back for unknown statuses', () => {
    const slices = countByStatus([{ status: 'ACTIVE' }, { status: 'REJECTED' }, { status: 'WEIRD' }])
    const byName = new Map(slices.map((s) => [s.name, s.color]))
    expect(byName.get('ACTIVE')).toBe('#10b981')
    expect(byName.get('REJECTED')).toBe('#ef4444')
    expect(byName.get('WEIRD')).toBeTruthy()
  })

  it('returns an empty array for no items', () => {
    expect(countByStatus([])).toEqual([])
  })
})

describe('bucketDatesByMonth', () => {
  const now = new Date(2026, 5, 15) // June 2026

  it('creates month buckets and counts matching dates', () => {
    const buckets = bucketDatesByMonth(
      ['2026-06-01', '2026-06-20', '2026-05-10', '2026-01-01', 'not-a-date'],
      2,
      1,
      now,
    )
    // monthsBack=2 → Apr..Jul range (start = May? start=now-month-2+1=Apr? compute: month 5-2+1=4 → May; end=June+1=Jul)
    const june = buckets.find((b) => b.value === 2)
    expect(june).toBeTruthy()
    const total = buckets.reduce((sum, b) => sum + b.value, 0)
    expect(total).toBe(3) // Jan is outside range; invalid skipped
  })
})

describe('bucketDatesByMonthSeries', () => {
  it('aggregates multiple series into month rows', () => {
    const now = new Date(2026, 5, 15)
    const rows = bucketDatesByMonthSeries(
      [
        { label: 'claims', dates: ['2026-06-01', '2026-06-15'] },
        { label: 'payments', dates: ['2026-05-10', 'bad-date'] },
      ],
      2,
      now,
    )
    expect(rows.length).toBeGreaterThan(0)
    const claimsTotal = rows.reduce((sum, r) => sum + ((r.claims as number) ?? 0), 0)
    const paymentsTotal = rows.reduce((sum, r) => sum + ((r.payments as number) ?? 0), 0)
    expect(claimsTotal).toBe(2)
    expect(paymentsTotal).toBe(1)
    expect(rows[0]).toHaveProperty('label')
  })
})
