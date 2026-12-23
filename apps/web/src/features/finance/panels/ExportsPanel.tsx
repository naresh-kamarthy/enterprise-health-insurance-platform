import {
  Alert,
  Pagination,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import type { FinanceReportExport } from '@ehim/contracts'
import { fetchUserDirectory } from '@/features/auth/api'
import { formatDateTimeIN } from '@/shared/lib/format'
import { listFinanceExports } from '../api'
import { SectionCard } from '@/shared/components/ui'

const EXPORTS_PAGE_SIZE = 10

export function ExportsPanel() {
  const [page, setPage] = useState(1)
  const exportsQuery = useQuery({
    queryKey: ['finance', 'exports'],
    queryFn: listFinanceExports,
  })
  const directoryQuery = useQuery({
    queryKey: ['user-directory'],
    queryFn: fetchUserDirectory,
  })
  const userNameById = useMemo(
    () => new Map((directoryQuery.data ?? []).map((user) => [user.id, user.displayName])),
    [directoryQuery.data],
  )
  const exports = exportsQuery.data ?? []
  const pageCount = Math.max(1, Math.ceil(exports.length / EXPORTS_PAGE_SIZE))
  const safePage = Math.min(page, pageCount)
  const pagedExports = exports.slice(
    (safePage - 1) * EXPORTS_PAGE_SIZE,
    safePage * EXPORTS_PAGE_SIZE,
  )

  return (
    <SectionCard
      title="Report export history"
      subtitle="Report exports generated from operational reports."
    >
        {exportsQuery.isError ? (
          <Alert severity="error">{(exportsQuery.error as Error).message}</Alert>
        ) : null}
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Exported at</TableCell>
              <TableCell>Report</TableCell>
              <TableCell>Group by</TableCell>
              <TableCell>Format</TableCell>
              <TableCell align="right">Rows</TableCell>
              <TableCell>Exported by</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {pagedExports.map((record: FinanceReportExport) => (
              <TableRow key={record.id}>
                <TableCell>{formatDateTimeIN(record.exportedAt)}</TableCell>
                <TableCell>{record.report}</TableCell>
                <TableCell>{record.groupBy}</TableCell>
                <TableCell>{record.format.toUpperCase()}</TableCell>
                <TableCell align="right">{record.rowCount}</TableCell>
                <TableCell>
                  {userNameById.get(record.exportedBy) ?? record.exportedBy}
                </TableCell>
              </TableRow>
            ))}
            {exports.length === 0 && !exportsQuery.isPending ? (
              <TableRow>
                <TableCell colSpan={6}>
                  <Typography variant="body2" color="text.secondary">
                    No report exports yet.
                  </Typography>
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
        {pageCount > 1 && (
          <Stack sx={{ alignItems: 'center', mt: 2 }}>
            <Pagination
              count={pageCount}
              page={safePage}
              onChange={(_event, value) => setPage(value)}
              color="primary"
              shape="rounded"
            />
          </Stack>
        )}
    </SectionCard>
  )
}
