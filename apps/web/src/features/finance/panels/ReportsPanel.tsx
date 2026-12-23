import {
  Alert,
  Box,
  Button,
  Chip,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Typography,
} from '@mui/material'
import {
  financeReportQuerySchema,
  type FinanceReportGroupBy,
  type FinanceReportResponse,
  type FinanceReportType,
} from '@ehim/contracts'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { formatINRFromPaise } from '@/shared/lib/format'
import {
  exportFinanceReport,
  getFinanceReport,
} from '../api'
import { exportFinanceReportPdf } from '../pdfExport'
import { SectionCard } from '@/shared/components/ui'
import { useToast } from '@/shared/components/toastContext'

const REPORT_TYPES: readonly FinanceReportType[] = ['coverage', 'claims', 'payments', 'commissions']
// Mirrors GROUP_BY_ALLOWED in finance-service — the backend rejects
// groupings that don't apply to the selected report.
const GROUP_BY_ALLOWED: Record<FinanceReportType, readonly FinanceReportGroupBy[]> = {
  coverage: ['product', 'member', 'month'],
  claims: ['type', 'status', 'member', 'month'],
  payments: ['status', 'product', 'member', 'agent', 'month'],
  commissions: ['status', 'type', 'member', 'month'],
}

function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function defaultRange(): { from: string; to: string } {
  const to = new Date()
  const from = new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000)
  return { from: toLocalInput(from), to: toLocalInput(to) }
}

const DEFAULT_RANGE = defaultRange()

export function ReportsPanel() {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [report, setReport] = useState<FinanceReportType>('commissions')
  const [groupBy, setGroupBy] = useState<FinanceReportGroupBy>('month')
  const allowedGroupBy = GROUP_BY_ALLOWED[report]
  const effectiveGroupBy = allowedGroupBy.includes(groupBy)
    ? groupBy
    : allowedGroupBy[0]
  const [from, setFrom] = useState(DEFAULT_RANGE.from)
  const [to, setTo] = useState(DEFAULT_RANGE.to)
  const [result, setResult] = useState<FinanceReportResponse | null>(null)
  const [rangeError, setRangeError] = useState<string | null>(null)
  const [page, setPage] = useState(0)
  const [rowsPerPage, setRowsPerPage] = useState(10)

  function parseReportQuery() {
    const fromDate = new Date(from)
    const toDate = new Date(to)
    const parsed = financeReportQuerySchema.safeParse({
      from: Number.isNaN(fromDate.getTime()) ? 'invalid' : fromDate.toISOString(),
      to: Number.isNaN(toDate.getTime()) ? 'invalid' : toDate.toISOString(),
      groupBy: effectiveGroupBy,
    })
    if (!parsed.success) {
      setRangeError(parsed.error.issues[0]?.message ?? 'Invalid report range')
      return null
    }
    setRangeError(null)
    return { from: parsed.data.from, to: parsed.data.to, groupBy: parsed.data.groupBy }
  }

  const reportMutation = useMutation({
    mutationFn: (query: { from: string; to: string; groupBy: FinanceReportGroupBy }) =>
      getFinanceReport(report, query),
    onSuccess: (data) => {
      setResult(data)
      setPage(0)
    },
    onError: (error) => toast.error((error as Error).message),
  })

  const exportMutation = useMutation({
    mutationFn: (query: { from: string; to: string; groupBy: FinanceReportGroupBy }) =>
      exportFinanceReport(report, query),
    onSuccess: ({ csv, export: record }) => {
      const blob = new Blob([csv], { type: 'text/csv' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      const stamp = record.exportedAt.slice(0, 19).replace(/[:T]/g, '-')
      anchor.download = `${record.report}-${record.groupBy}-${stamp}.csv`
      anchor.click()
      URL.revokeObjectURL(url)
      void queryClient.invalidateQueries({ queryKey: ['finance', 'exports'] })
      toast.success('Report exported.')
    },
    onError: (error) => toast.error((error as Error).message),
  })

  const pdfAuditMutation = useMutation({
    mutationFn: (query: { from: string; to: string; groupBy: FinanceReportGroupBy }) =>
      exportFinanceReport(report, { ...query, format: 'pdf' }),
  })

  async function exportPdf() {
    /* v8 ignore next 3 -- export buttons only render when a result exists */
    if (!result) return
    try {
      await pdfAuditMutation.mutateAsync({
        from: result.from,
        to: result.to,
        groupBy: result.groupBy,
      })
    } catch (error) {
      toast.error((error as Error).message)
      return
    }
    await exportFinanceReportPdf(result)
    void queryClient.invalidateQueries({ queryKey: ['finance', 'exports'] })
    toast.success('Report exported.')
  }

  function runReport() {
    const query = parseReportQuery()
    if (query) reportMutation.mutate(query)
  }

  function exportCsv() {
    /* v8 ignore next 3 -- export buttons only render when a result exists */
    if (!result) return
    exportMutation.mutate({
      from: result.from,
      to: result.to,
      groupBy: result.groupBy,
    })
  }

  const reportRows = result?.rows ?? []
  const totalRecords = reportRows.reduce((sum, row) => sum + row.count, 0)
  const grandTotalPaise = reportRows.reduce<number | null>(
    (sum, row) => (row.totalPaise === null ? sum : (sum ?? 0) + row.totalPaise),
    null,
  )

  return (
    <SectionCard title="Operational reports" subtitle="Aggregate coverage, claims, payments, and commission metrics.">
        <Stack spacing={2}>
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            spacing={2}
            sx={{ alignItems: { md: 'center' } }}
          >
            <FormControl size="small" sx={{ minWidth: 160 }}>
              <InputLabel>Report</InputLabel>
              <Select
                label="Report"
                value={report}
                onChange={(e) => setReport(e.target.value as FinanceReportType)}
              >
                {REPORT_TYPES.map((type) => (
                  <MenuItem key={type} value={type}>
                    {type}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl size="small" sx={{ minWidth: 140 }}>
              <InputLabel>Group by</InputLabel>
              <Select
                label="Group by"
                value={effectiveGroupBy}
                onChange={(e) => setGroupBy(e.target.value as FinanceReportGroupBy)}
              >
                {allowedGroupBy.map((option) => (
                  <MenuItem key={option} value={option}>
                    {option}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <TextField
              size="small"
              label="From"
              type="datetime-local"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
            />
            <TextField
              size="small"
              label="To"
              type="datetime-local"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
            />
            <Button
              variant="contained"
              onClick={runReport}
              disabled={reportMutation.isPending}
              sx={{ ml: { md: 'auto' }, alignSelf: { xs: 'flex-start', md: 'center' } }}
            >
              {reportMutation.isPending ? 'Running…' : 'Run report'}
            </Button>
          </Stack>
          {rangeError ? <Alert severity="error">{rangeError}</Alert> : null}

          {result ? (
            <Stack spacing={1.5}>
              <Stack
                direction={{ xs: 'column', md: 'row' }}
                spacing={1}
                sx={{
                  alignItems: { md: 'center' },
                  justifyContent: 'space-between',
                }}
              >
                <Stack
                  direction="row"
                  spacing={1}
                  sx={{ alignItems: 'center', flexWrap: 'wrap' }}
                >
                  <Typography variant="subtitle2">
                    {result.report} · grouped by {result.groupBy}
                  </Typography>
                  <Chip size="small" variant="outlined" label={`${reportRows.length} groups`} />
                  <Chip size="small" variant="outlined" label={`${totalRecords} records`} />
                  {grandTotalPaise !== null ? (
                    <Chip
                      size="small"
                      color="primary"
                      variant="outlined"
                      label={`Total ${formatINRFromPaise(grandTotalPaise)}`}
                    />
                  ) : null}
                </Stack>
                <Stack direction="row" spacing={1}>
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={exportCsv}
                    disabled={exportMutation.isPending}
                  >
                    Export CSV
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={exportPdf}
                    disabled={pdfAuditMutation.isPending}
                  >
                    Export PDF
                  </Button>
                </Stack>
              </Stack>
              <Box
                sx={{
                  height: { xs: 'auto', md: 480 },
                  maxHeight: { xs: 480, md: 'none' },
                  overflowY: 'auto',
                  border: '1px solid #eef1f6',
                  borderRadius: '12px',
                  pr: 0.5,
                  mr: -0.5,
                  '&::-webkit-scrollbar': { width: 8 },
                  '&::-webkit-scrollbar-thumb': {
                    bgcolor: '#d8deea',
                    borderRadius: '8px',
                    border: '2px solid #ffffff',
                  },
                  '&::-webkit-scrollbar-track': { bgcolor: 'transparent' },
                }}
              >
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ minWidth: 280, position: 'sticky', top: 0, bgcolor: '#ffffff', zIndex: 1 }}>Key</TableCell>
                    <TableCell align="right" sx={{ width: 120, position: 'sticky', top: 0, bgcolor: '#ffffff', zIndex: 1 }}>Count</TableCell>
                    <TableCell align="right" sx={{ width: 180, position: 'sticky', top: 0, bgcolor: '#ffffff', zIndex: 1 }}>Total</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {reportRows
                    .slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage)
                    .map((row) => (
                    <TableRow key={row.key}>
                      <TableCell>{row.key}</TableCell>
                      <TableCell align="right">{row.count}</TableCell>
                      <TableCell align="right">
                        {row.totalPaise === null ? '—' : formatINRFromPaise(row.totalPaise)}
                      </TableCell>
                    </TableRow>
                  ))}
                  {reportRows.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={3}>
                        <Typography variant="body2" color="text.secondary">
                          No data in the selected range.
                        </Typography>
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
              </Box>
              {reportRows.length > rowsPerPage ? (
                <TablePagination
                  component="div"
                  count={reportRows.length}
                  page={page}
                  onPageChange={(_event, newPage) => setPage(newPage)}
                  rowsPerPage={rowsPerPage}
                  onRowsPerPageChange={(event) => {
                    setRowsPerPage(parseInt(event.target.value, 10))
                    setPage(0)
                  }}
                  rowsPerPageOptions={[10, 25, 50, 100]}
                />
              ) : null}
            </Stack>
          ) : (
            <Box
              sx={{
                border: '1px dashed',
                borderColor: 'divider',
                borderRadius: 1,
                p: 4,
                textAlign: 'center',
              }}
            >
              <Typography variant="body2" color="text.secondary">
                Configure the filters and run a report to see aggregated results.
              </Typography>
            </Box>
          )}
        </Stack>
    </SectionCard>
  )
}
