import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DonutStatusCard,
  FinanceTrendCard,
  MonthlyVolumeCard,
  StatusBarCard,
} from './dashboardCharts'
import type { StatusSlice } from './dashboardChartUtils'

vi.mock('@/features/finance/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/finance/api')>()
  return {
    ...actual,
    getFinanceReport: vi.fn(async () => ({
      reportType: 'coverage',
      generatedAt: '2026-01-01T00:00:00.000Z',
      rows: [
        { key: '2025-11', count: 3, totalPaise: 150000 },
        { key: '2025-12', count: 5, totalPaise: 250000 },
        { key: '2026-01', count: 0, totalPaise: null },
      ],
    })),
  }
})

const slices: StatusSlice[] = [
  { name: 'ACTIVE', value: 4, color: '#10b981' },
  { name: 'PENDING', value: 2, color: '#f59e0b' },
]

function renderChart(ui: React.ReactNode) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {ui}
    </QueryClientProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('dashboard chart cards', () => {
  it('renders DonutStatusCard with data and switches dataset tabs', () => {
    renderChart(
      <DonutStatusCard
        title="Status mix"
        datasets={[
          { label: 'Claims', slices },
          { label: 'Prior auth', slices: [{ name: 'OPEN', value: 1, color: '#0ea5e9' }] },
        ]}
      />,
    )
    expect(screen.getByText('Status mix')).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Prior auth' }))
    expect(screen.getByRole('tab', { name: 'Prior auth' })).toBeTruthy()
  })

  it('renders DonutStatusCard empty state', () => {
    renderChart(<DonutStatusCard title="Empty" datasets={[{ label: 'X', slices: [] }]} />)
    expect(screen.getByText('No data in range')).toBeTruthy()
  })

  it('renders StatusBarCard with slices and empty state', () => {
    const { unmount } = renderChart(<StatusBarCard title="Bars" slices={slices} />)
    expect(screen.getByText('Bars')).toBeTruthy()
    unmount()
    renderChart(<StatusBarCard title="Bars empty" slices={[]} />)
    expect(screen.getAllByText('No data in range').length).toBeGreaterThan(0)
  })

  it('renders MonthlyVolumeCard with series and empty state', () => {
    const { unmount } = renderChart(
      <MonthlyVolumeCard
        title="Volume"
        series={[{ label: 'Claims', color: '#2f4ecb', dates: ['2026-01-05', '2026-01-20'] }]}
        monthsBack={2}
      />,
    )
    expect(screen.getByText('Volume')).toBeTruthy()
    unmount()
    renderChart(
      <MonthlyVolumeCard title="Volume empty" series={[{ label: 'X', color: '#000', dates: [] }]} />,
    )
    expect(screen.getAllByText('No data in range').length).toBeGreaterThan(0)
  })

  it('renders FinanceTrendCard and switches report chips', async () => {
    renderChart(<FinanceTrendCard enabled />)
    expect(screen.getByText('Financial trends')).toBeTruthy()
    fireEvent.click(screen.getByText('Claims'))
    expect(screen.getByText('Claims')).toBeTruthy()
    fireEvent.click(screen.getByText('Commissions'))
  })

  it('renders FinanceTrendCard disabled without fetching', () => {
    renderChart(<FinanceTrendCard enabled={false} />)
    expect(screen.getByText('Financial trends')).toBeTruthy()
  })
})
