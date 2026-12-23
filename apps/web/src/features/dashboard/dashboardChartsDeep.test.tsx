import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DonutStatusCard,
  FinanceTrendCard,
  MonthlyVolumeCard,
  StatusBarCard,
} from './dashboardCharts'
import type { StatusSlice } from './dashboardChartUtils'
import { getFinanceReport } from '@/features/finance/api'

// Render chart primitives as plain wrappers so formatter callbacks and
// structural JSX execute in jsdom (ResponsiveContainer has no layout there).
vi.mock('recharts', () => {
  const passthrough = ({ children }: { children?: React.ReactNode }) => (
    <div data-testid="chart">{children}</div>
  )
  const invokeFormatters = (props: Record<string, unknown>) => {
    const tickFormatter = props.tickFormatter as ((v: number) => string) | undefined
    tickFormatter?.(500)
    tickFormatter?.(1500)
    const formatter = props.formatter as ((v: unknown, n?: unknown) => unknown) | undefined
    formatter?.(5, 'total')
    formatter?.(5, 'count')
    formatter?.(5, 'name')
    const legendFormatter = props.formatter as ((v: string) => React.ReactNode) | undefined
    void legendFormatter?.('ACTIVE')
    return null
  }
  return {
    ResponsiveContainer: passthrough,
    PieChart: passthrough,
    BarChart: passthrough,
    ComposedChart: passthrough,
    Pie: passthrough,
    Cell: () => <span data-testid="cell" />,
    Bar: () => null,
    Line: () => null,
    CartesianGrid: () => null,
    XAxis: invokeFormatters,
    YAxis: invokeFormatters,
    Tooltip: invokeFormatters,
    Legend: invokeFormatters,
  }
})

vi.mock('@/features/finance/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/finance/api')>()
  return {
    ...actual,
    getFinanceReport: vi.fn(async () => ({
      report: 'coverage',
      from: '2025-08-01T00:00:00.000Z',
      to: '2026-02-01T00:00:00.000Z',
      groupBy: 'month',
      rows: [
        { key: '2025-11', count: 3, totalPaise: 150000 },
        { key: '2025-12', count: 5, totalPaise: 250000 },
        { key: 'not-a-month', count: 1, totalPaise: null },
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

afterEach(cleanup)

describe('dashboard chart internals', () => {
  it('renders DonutStatusCard pie internals and legend formatter', () => {
    renderChart(
      <DonutStatusCard
        title="Status mix"
        subtitle="Sub"
        datasets={[{ label: 'Claims', slices }]}
      />,
    )
    expect(screen.getAllByTestId('cell').length).toBe(2)
    expect(screen.getByText('Status mix')).toBeTruthy()
  })

  it('renders StatusBarCard and MonthlyVolumeCard chart internals', () => {
    const { unmount } = renderChart(<StatusBarCard title="Bars" slices={slices} />)
    expect(screen.getByText('Bars')).toBeTruthy()
    unmount()
    const thisMonth = new Date().toISOString().slice(0, 7)
    renderChart(
      <MonthlyVolumeCard
        title="Volume"
        series={[{ label: 'Claims', color: '#2f4ecb', dates: [`${thisMonth}-05`, `${thisMonth}-20`] }]}
        monthsBack={3}
      />,
    )
    expect(screen.getByText('Volume')).toBeTruthy()
  })

  it('handles an empty dataset list in DonutStatusCard', () => {
    renderChart(<DonutStatusCard title="Empty mix" datasets={[]} />)
    expect(screen.getByText('Empty mix')).toBeTruthy()
  })

  it('shows the empty state when the finance report has no rows', async () => {
    vi.mocked(getFinanceReport).mockResolvedValueOnce({
      report: 'coverage',
      from: '2025-08-01T00:00:00.000Z',
      to: '2026-02-01T00:00:00.000Z',
      groupBy: 'month',
      rows: [],
    } as never)
    renderChart(<FinanceTrendCard enabled />)
    expect(await screen.findByText('No data in range')).toBeTruthy()
  })

  it('renders FinanceTrendCard composed chart internals', async () => {
    renderChart(<FinanceTrendCard enabled />)
    expect(await screen.findByText('Financial trends')).toBeTruthy()
    expect((await screen.findAllByTestId('chart')).length).toBeGreaterThan(0)
  })
})
