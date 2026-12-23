import { describe, expect, it, vi } from 'vitest'
import type { FinanceReportResponse } from '@ehim/contracts'

const save = vi.fn()
const text = vi.fn()
const setFontSize = vi.fn()
const setTextColor = vi.fn()
const autoTable = vi.fn()

vi.mock('jspdf', () => ({
  jsPDF: class {
    setFontSize = setFontSize
    setTextColor = setTextColor
    text = text
    save = save
  },
}))

vi.mock('jspdf-autotable', () => ({ autoTable }))

import { exportFinanceReportPdf } from '@/features/finance/pdfExport'

const report: FinanceReportResponse = {
  report: 'payments',
  from: '2026-01-01T00:00:00.000Z',
  to: '2026-02-01T00:00:00.000Z',
  groupBy: 'month',
  rows: [
    { key: '2026-01', count: 3, totalPaise: 123456 },
    { key: '2026-02', count: 1, totalPaise: null },
  ],
}

describe('exportFinanceReportPdf', () => {
  it('builds a PDF with report metadata and formatted rows', async () => {
    await exportFinanceReportPdf(report)

    expect(text).toHaveBeenCalledWith('payments report', 14, 15)
    expect(autoTable).toHaveBeenCalledOnce()
    const [, config] = autoTable.mock.calls[0] as unknown as [
      unknown,
      { body: string[][]; head: string[][] },
    ]
    expect(config.head).toEqual([['Key', 'Count', 'Total (INR)']])
    expect(config.body[0]?.[2]).toContain('INR 1,234.56')
    expect(config.body[1]?.[2]).toBe('—')
    expect(save).toHaveBeenCalledWith(expect.stringMatching(/^payments-month-.+\.pdf$/))
  })
})
