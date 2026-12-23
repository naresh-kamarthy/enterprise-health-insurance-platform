import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { FinanceReportResponse } from '@ehim/contracts'
import { ReportsPanel } from '@/features/finance/panels/ReportsPanel'
import { renderWithProviders, setRole, chooseMuiSelect, stubFetch, jsonResponse } from './helpers'

const save = vi.fn()
const autoTable = vi.fn()

vi.mock('jspdf', () => ({
  jsPDF: class {
    setFontSize = vi.fn()
    setTextColor = vi.fn()
    text = vi.fn()
    save = save
  },
}))
vi.mock('jspdf-autotable', () => ({ autoTable }))

const reportResult: FinanceReportResponse = {
  report: 'claims',
  from: '2026-01-01T00:00:00.000Z',
  to: '2026-02-01T00:00:00.000Z',
  groupBy: 'status',
  rows: [
    { key: 'APPROVED', count: 2, totalPaise: 150000 },
    { key: 'DENIED', count: 1, totalPaise: null },
  ],
}

const exportRecord = {
  id: 'exp_1',
  report: 'claims',
  from: '2026-01-01T00:00:00.000Z',
  to: '2026-02-01T00:00:00.000Z',
  groupBy: 'status',
  format: 'csv',
  rowCount: 2,
  exportedBy: 'usr_admin',
  exportedAt: '2026-02-01T10:00:00.000Z',
}

function financeFetch(options?: { report?: unknown; exportStatus?: number }) {
  return (url: string, init?: RequestInit) => {
    if (url.includes('/api/v1/finance/reports/') && url.includes('/export')) {
      if (options?.exportStatus && options.exportStatus >= 400) {
        return jsonResponse({ error: { code: 'X', message: 'Export failed' } }, options.exportStatus)
      }
      const format = init?.body ? JSON.parse(String(init.body)).format : 'csv'
      return jsonResponse({
        export: { ...exportRecord, format },
        csv: 'key,count\nAPPROVED,2\n',
      })
    }
    if (url.includes('/api/v1/finance/reports/')) {
      if (options?.report instanceof Response) return options.report
      return jsonResponse(options?.report ?? reportResult)
    }
    return undefined
  }
}

async function runReport() {
  fireEvent.click(screen.getByRole('button', { name: 'Run report' }))
}

describe('ReportsPanel', () => {
  it('runs a report and renders grouped rows with totals', async () => {
    setRole('PLATFORM_ADMIN')
    stubFetch(financeFetch())
    renderWithProviders(<ReportsPanel />)

    await chooseMuiSelect('Report', 'claims')
    await chooseMuiSelect('Group by', 'status')
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-01-01T00:00' } })
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-02-01T00:00' } })
    await runReport()

    expect(await screen.findByText('APPROVED')).toBeTruthy()
    expect(screen.getByText('DENIED')).toBeTruthy()
    expect(screen.getByText('2 groups')).toBeTruthy()
    expect(screen.getByText('3 records')).toBeTruthy()
    expect(screen.getAllByText(/Total/).length).toBeGreaterThan(0)
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/finance/reports/claims'),
        expect.anything(),
      ),
    )
  })

  it('shows a validation error when the range is inverted', async () => {
    setRole('PLATFORM_ADMIN')
    stubFetch(financeFetch())
    renderWithProviders(<ReportsPanel />)

    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2999-01-01T00:00' } })
    await runReport()
    expect(await screen.findByText('from must be before to')).toBeTruthy()
  })

  it('surfaces report failures via toast', async () => {
    setRole('PLATFORM_ADMIN')
    stubFetch(financeFetch({ report: jsonResponse({ error: { code: 'X', message: 'Report exploded' } }, 500) }))
    renderWithProviders(<ReportsPanel />)

    await runReport()
    expect(await screen.findByText('Report exploded')).toBeTruthy()
  })

  it('exports CSV and PDF reports', async () => {
    setRole('PLATFORM_ADMIN')
    stubFetch(financeFetch())
    const createObjectURL = vi.fn(() => 'blob:mock')
    const revokeObjectURL = vi.fn()
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true })
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true })
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    renderWithProviders(<ReportsPanel />)
    await runReport()
    await screen.findByText('APPROVED')

    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }))
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/finance/reports/commissions/export'),
        expect.objectContaining({ method: 'POST' }),
      ),
    )
    await screen.findByText('Report exported.')

    fireEvent.click(screen.getByRole('button', { name: 'Export PDF' }))
    await waitFor(() => expect(save).toHaveBeenCalled())
    await screen.findAllByText('Report exported.')

    clickSpy.mockRestore()
  })

  it('shows a toast when the PDF audit export fails', async () => {
    setRole('PLATFORM_ADMIN')
    stubFetch(financeFetch({ exportStatus: 500 }))
    renderWithProviders(<ReportsPanel />)

    await runReport()
    await screen.findByText('APPROVED')
    fireEvent.click(screen.getByRole('button', { name: 'Export PDF' }))
    expect(await screen.findByText('Export failed')).toBeTruthy()
  })

  it('shows a toast when the CSV export fails', async () => {
    setRole('PLATFORM_ADMIN')
    // Report succeeds, export fails — need per-URL control.
    stubFetch((url: string) => {
      if (url.includes('/export')) {
        return jsonResponse({ error: { code: 'X', message: 'CSV export failed' } }, 500)
      }
      if (url.includes('/api/v1/finance/reports/')) return jsonResponse(reportResult)
      return undefined
    })
    renderWithProviders(<ReportsPanel />)

    await runReport()
    await screen.findByText('APPROVED')
    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }))
    expect(await screen.findByText('CSV export failed')).toBeTruthy()
  })

  it('paginates report rows', async () => {
    setRole('PLATFORM_ADMIN')
    const rows = Array.from({ length: 12 }, (_, i) => ({
      key: `GROUP-${String(i + 1).padStart(2, '0')}`,
      count: 1,
      totalPaise: 1000,
    }))
    stubFetch(financeFetch({ report: { ...reportResult, rows } }))
    renderWithProviders(<ReportsPanel />)

    await runReport()
    expect(await screen.findByText('GROUP-01')).toBeTruthy()
    expect(screen.queryByText('GROUP-12')).toBeNull()

    const pagination = document.querySelector('.MuiTablePagination-root') as HTMLElement
    const nextButton = within(pagination).getAllByRole('button')[1]
    fireEvent.click(nextButton)
    expect(await screen.findByText('GROUP-12')).toBeTruthy()
    expect(screen.queryByText('GROUP-01')).toBeNull()

    // Increasing rows per page shows every row on a single page.
    const rowsSelect = within(pagination).getByLabelText(/rows per page/i)
    fireEvent.mouseDown(rowsSelect)
    fireEvent.click(await screen.findByRole('option', { name: '25' }))
    expect(await screen.findByText('GROUP-01')).toBeTruthy()
    expect(screen.getByText('GROUP-12')).toBeTruthy()
  })
})
