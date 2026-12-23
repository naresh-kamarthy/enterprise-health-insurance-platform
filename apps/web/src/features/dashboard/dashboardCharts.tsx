import {
  Box,
  Chip,
  Stack,
  Tab,
  Tabs,
  Typography,
  type SxProps,
  type Theme,
} from '@mui/material'
import { useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useQuery } from '@tanstack/react-query'
import type { FinanceReportType } from '@ehim/contracts'
import { getFinanceReport } from '../finance/api'
import { bucketDatesByMonthSeries, type StatusSlice } from './dashboardChartUtils'
import { SectionCard, EmptyState } from '@/shared/components/ui'

function ChartCard({
  title,
  subtitle,
  actions,
  children,
  height = 260,
  sx,
}: {
  title: string
  subtitle?: string
  actions?: React.ReactNode
  children: React.ReactNode
  height?: number
  sx?: SxProps<Theme>
}) {
  return (
    <SectionCard
      title={title}
      subtitle={subtitle}
      actions={actions}
      disableHeaderDivider
      contentSx={{ pt: 2 }}
      sx={sx}
    >
      <Box sx={{ height }}>{children}</Box>
    </SectionCard>
  )
}

function ChartEmpty({ label = 'No data in range' }: { label?: string }) {
  return (
    <Box sx={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <EmptyState title={label} />
    </Box>
  )
}

const tooltipStyle = {
  borderRadius: 10,
  border: '1px solid #e2e8f0',
  fontSize: 12,
  boxShadow: '0 8px 20px -8px rgba(15,23,42,0.2)',
} as const

export function DonutStatusCard({
  title,
  subtitle,
  datasets,
  height = 260,
}: {
  title: string
  subtitle?: string
  datasets: { label: string; slices: StatusSlice[] }[]
  height?: number
}) {
  const [tab, setTab] = useState(0)
  const active = datasets[Math.min(tab, datasets.length - 1)]
  const total = active?.slices.reduce((sum, slice) => sum + slice.value, 0) ?? 0

  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      height={height}
      actions={
        datasets.length > 1 ? (
          <Tabs
            value={Math.min(tab, datasets.length - 1)}
            onChange={(_, value: number) => setTab(value)}
            sx={{ minHeight: 30, '& .MuiTab-root': { minHeight: 30, py: 0.5, textTransform: 'none', fontSize: '0.75rem' } }}
          >
            {datasets.map((dataset) => (
              <Tab key={dataset.label} label={dataset.label} />
            ))}
          </Tabs>
        ) : undefined
      }
    >
      {!active || total === 0 ? (
        <ChartEmpty />
      ) : (
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={active.slices}
              dataKey="value"
              nameKey="name"
              innerRadius="58%"
              outerRadius="85%"
              paddingAngle={2}
              strokeWidth={0}
            >
              {active.slices.map((slice) => (
                <Cell key={slice.name} fill={slice.color} />
              ))}
            </Pie>
            <Tooltip
              contentStyle={tooltipStyle}
              formatter={(value, name) => [value, name]}
            />
            <Legend
              layout="vertical"
              align="right"
              verticalAlign="middle"
              iconType="circle"
              iconSize={8}
              formatter={(value: string) => (
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  {value}
                </Typography>
              )}
            />
            <text
              x="38%"
              y="50%"
              textAnchor="middle"
              dominantBaseline="middle"
              style={{ fontSize: 22, fontWeight: 800, fill: '#0f172a' }}
            >
              {total}
            </text>
            <text
              x="38%"
              y="58%"
              textAnchor="middle"
              dominantBaseline="middle"
              style={{ fontSize: 10, fill: '#64748b', letterSpacing: '0.08em', textTransform: 'uppercase' }}
            >
              total
            </text>
          </PieChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  )
}

export function StatusBarCard({
  title,
  subtitle,
  slices,
  height = 260,
}: {
  title: string
  subtitle?: string
  slices: StatusSlice[]
  height?: number
}) {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0)
  return (
    <ChartCard title={title} subtitle={subtitle} height={height}>
      {total === 0 ? (
        <ChartEmpty />
      ) : (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={slices} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
            <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} allowDecimals={false} />
            <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'rgba(148,163,184,0.08)' }} />
            <Bar dataKey="value" name="Count" radius={[6, 6, 0, 0]} maxBarSize={48}>
              {slices.map((slice) => (
                <Cell key={slice.name} fill={slice.color} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  )
}

export function MonthlyVolumeCard({
  title,
  subtitle,
  series,
  monthsBack = 5,
  height = 260,
}: {
  title: string
  subtitle?: string
  series: { label: string; color: string; dates: readonly string[] }[]
  monthsBack?: number
  height?: number
}) {
  // Captured once per mount so month buckets stay stable across re-renders.
  const [now] = useState(() => new Date())
  const data = useMemo(
    () =>
      bucketDatesByMonthSeries(
        series.map((s) => ({ label: s.label, dates: s.dates })),
        monthsBack,
        now,
      ),
    [series, monthsBack, now],
  )

  const isEmpty = data.every((row) => series.every((s) => !row[s.label]))

  return (
    <ChartCard title={title} subtitle={subtitle} height={height}>
      {isEmpty ? (
        <ChartEmpty />
      ) : (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} allowDecimals={false} />
            <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'rgba(148,163,184,0.08)' }} />
            <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
            {series.map((s) => (
              <Bar key={s.label} dataKey={s.label} fill={s.color} radius={[4, 4, 0, 0]} maxBarSize={28} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  )
}

const FINANCE_REPORTS: { id: FinanceReportType; label: string }[] = [
  { id: 'coverage', label: 'Coverage' },
  { id: 'claims', label: 'Claims' },
  { id: 'commissions', label: 'Commissions' },
]

function formatMonthKey(key: string): string {
  const parsed = new Date(`${key}-01T00:00:00`)
  if (Number.isNaN(parsed.getTime())) return key
  return parsed.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })
}

const REPORT_RANGE = (() => {
  const to = new Date()
  const from = new Date(to.getFullYear(), to.getMonth() - 5, 1)
  return { from: from.toISOString(), to: to.toISOString() }
})()

export function FinanceTrendCard({ enabled }: { enabled: boolean }) {
  const [report, setReport] = useState<FinanceReportType>('coverage')

  const reportQuery = useQuery({
    queryKey: ['finance', 'report', report, REPORT_RANGE.from],
    queryFn: () => getFinanceReport(report, { ...REPORT_RANGE, groupBy: 'month' }),
    enabled,
    refetchInterval: 60_000,
  })

  const chartData = useMemo(() => {
    const rows = reportQuery.data?.rows ?? []
    return [...rows]
      .sort((a, b) => a.key.localeCompare(b.key))
      .map((row) => ({
        month: formatMonthKey(row.key),
        count: row.count,
        total: row.totalPaise !== null ? row.totalPaise / 100 : 0,
      }))
  }, [reportQuery.data])

  const isEmpty = chartData.length === 0 || chartData.every((row) => row.count === 0)

  return (
    <ChartCard
      title="Financial trends"
      subtitle="Monthly report aggregates · INR"
      height={300}
      sx={{ gridColumn: { xl: 'span 2' } }}
      actions={
        <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
          {FINANCE_REPORTS.map((item) => (
            <Chip
              key={item.id}
              size="small"
              label={item.label}
              onClick={() => setReport(item.id)}
              color={report === item.id ? 'primary' : 'default'}
              variant={report === item.id ? 'filled' : 'outlined'}
              sx={{ fontWeight: 600, fontSize: '0.68rem', height: 24 }}
            />
          ))}
        </Stack>
      }
    >
      {reportQuery.isPending ? (
        <ChartEmpty label="Loading report…" />
      ) : isEmpty ? (
        <ChartEmpty />
      ) : (
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top: 8, right: 0, left: -14, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
            <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
            <YAxis yAxisId="count" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} allowDecimals={false} />
            <YAxis
              yAxisId="total"
              orientation="right"
              tick={{ fontSize: 11, fill: '#64748b' }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(value: number) => `₹${value >= 1000 ? `${(value / 1000).toFixed(0)}k` : value}`}
            />
            <Tooltip
              contentStyle={tooltipStyle}
              formatter={(value, name) =>
                name === 'total' ? [`₹${Number(value).toLocaleString('en-IN')}`, 'Value'] : [value, 'Count']
              }
            />
            <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
            <Bar yAxisId="count" dataKey="count" name="Count" fill="#2f4ecb" radius={[4, 4, 0, 0]} maxBarSize={28} />
            <Line
              yAxisId="total"
              type="monotone"
              dataKey="total"
              name="Value (₹)"
              stroke="#0f766e"
              strokeWidth={2.5}
              dot={{ r: 3, fill: '#0f766e' }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  )
}
