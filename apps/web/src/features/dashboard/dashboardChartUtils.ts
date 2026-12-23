export interface StatusSlice {
  name: string
  value: number
  color: string
}

const STATUS_COLORS: Record<string, string> = {
  ACTIVE: '#10b981',
  APPROVED: '#10b981',
  ACCEPTED: '#10b981',
  PAID: '#10b981',
  SUCCEEDED: '#10b981',
  CLOSED: '#10b981',
  COMPLETED: '#10b981',
  SETTLED: '#10b981',
  RESOLVED: '#10b981',
  VERIFIED: '#10b981',
  ELIGIBLE: '#10b981',
  SUBMITTED: '#f59e0b',
  PENDING: '#f59e0b',
  IN_REVIEW: '#f59e0b',
  UNDER_REVIEW: '#f59e0b',
  OPEN: '#f59e0b',
  REQUESTED: '#f59e0b',
  ACCRUED: '#38bdf8',
  PROCESSING: '#38bdf8',
  QUOTED: '#38bdf8',
  IN_PROGRESS: '#38bdf8',
  FINDINGS_RECORDED: '#38bdf8',
  RECEIVED: '#6366f1',
  PARTIALLY_APPROVED: '#38bdf8',
  REJECTED: '#ef4444',
  DECLINED: '#ef4444',
  FAILED: '#ef4444',
  DENIED: '#ef4444',
  SUSPENDED: '#ef4444',
  CANCELLED: '#94a3b8',
  CANCELED: '#94a3b8',
  LAPSED: '#94a3b8',
  EXPIRED: '#94a3b8',
  RENEWED: '#94a3b8',
  DRAFT: '#94a3b8',
  RETIRED: '#94a3b8',
  TERMINATED: '#94a3b8',
  WITHDRAWN: '#94a3b8',
  VOID: '#94a3b8',
  NOT_REQUIRED: '#94a3b8',
}

const FALLBACK_PALETTE = ['#2f4ecb', '#0f766e', '#8b5cf6', '#f59e0b', '#ec4899', '#64748b']

function statusColor(status: string, index = 0): string {
  return STATUS_COLORS[status.toUpperCase()] ?? FALLBACK_PALETTE[index % FALLBACK_PALETTE.length]
}

export function countByStatus<T extends { status: string }>(
  items: readonly T[],
  maxSlices = 6,
): StatusSlice[] {
  const counts = new Map<string, number>()
  for (const item of items) {
    counts.set(item.status, (counts.get(item.status) ?? 0) + 1)
  }
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1])
  const head = sorted.slice(0, maxSlices)
  const rest = sorted.slice(maxSlices)
  const slices: StatusSlice[] = head.map(([status, value], index) => ({
    name: status,
    value,
    color: statusColor(status, index),
  }))
  if (rest.length > 0) {
    slices.push({
      name: 'Other',
      value: rest.reduce((sum, [, value]) => sum + value, 0),
      color: '#94a3b8',
    })
  }
  return slices
}

interface MonthBucket {
  label: string
  value: number
}

function monthKey(date: Date) {
  return `${date.getFullYear()}-${date.getMonth()}`
}

function monthLabel(year: number, month: number) {
  return new Date(year, month, 1).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })
}

function parseChartDate(iso: string): Date {
  // Date-only strings (YYYY-MM-DD) are parsed as UTC midnight by `new Date`;
  // anchor them to local midnight so month buckets stay correct in any TZ.
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00`) : new Date(iso)
}

export function bucketDatesByMonth(
  dates: readonly string[],
  monthsBack: number,
  monthsForward = 0,
  now: Date = new Date(),
): MonthBucket[] {
  const start = new Date(now.getFullYear(), now.getMonth() - monthsBack + 1, 1)
  const end = new Date(now.getFullYear(), now.getMonth() + monthsForward, 1)
  const buckets = new Map<string, MonthBucket>()
  for (let d = new Date(start); d <= end; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    buckets.set(monthKey(d), { label: monthLabel(d.getFullYear(), d.getMonth()), value: 0 })
  }
  for (const iso of dates) {
    const date = parseChartDate(iso)
    if (Number.isNaN(date.getTime())) continue
    const bucket = buckets.get(monthKey(date))
    if (bucket) bucket.value += 1
  }
  return [...buckets.values()]
}

export function bucketDatesByMonthSeries(
  series: readonly { label: string; dates: readonly string[] }[],
  monthsBack: number,
  now: Date = new Date(),
): { label: string; [key: string]: number | string }[] {
  const start = new Date(now.getFullYear(), now.getMonth() - monthsBack + 1, 1)
  const rows = new Map<string, { label: string; [key: string]: number | string }>()
  for (let d = new Date(start); d <= now; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    const key = monthKey(d)
    rows.set(key, { label: monthLabel(d.getFullYear(), d.getMonth()) })
  }
  for (const s of series) {
    for (const iso of s.dates) {
      const date = parseChartDate(iso)
      if (Number.isNaN(date.getTime())) continue
      const row = rows.get(monthKey(date))
      if (row) row[s.label] = ((row[s.label] as number | undefined) ?? 0) + 1
    }
  }
  return [...rows.values()]
}
