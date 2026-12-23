import {
  Alert,
  Pagination,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { listAgents } from '@/features/agents/api'
import { formatDateTimeIN, formatINRFromPaise } from '@/shared/lib/format'
import { listCommissions } from '../api'
import { SectionCard } from '@/shared/components/ui'

const LEDGER_PAGE_SIZE = 10

export function LedgerPanel() {
  const [ruleId, setRuleId] = useState('')
  const [page, setPage] = useState(1)

  const ledgerQuery = useQuery({
    queryKey: ['finance', 'commissions', ruleId],
    queryFn: () =>
      listCommissions({
        status: 'ACCRUED',
        limit: 200,
        ...(ruleId.trim() ? { ruleId: ruleId.trim() } : {}),
      }),
  })

  const entries = ledgerQuery.data?.entries ?? []
  const summary = ledgerQuery.data?.summary
  const pageCount = Math.max(1, Math.ceil(entries.length / LEDGER_PAGE_SIZE))
  const safePage = Math.min(page, pageCount)
  const pagedEntries = entries.slice(
    (safePage - 1) * LEDGER_PAGE_SIZE,
    safePage * LEDGER_PAGE_SIZE,
  )

  const agentsQuery = useQuery({
    queryKey: ['agents', 'commission-ledger-names'],
    queryFn: () => listAgents({ limit: 200 }),
  })
  const agentNameById = useMemo(
    () => new Map((agentsQuery.data ?? []).map((agent) => [agent.id, agent.fullName])),
    [agentsQuery.data],
  )

  return (
    <SectionCard title="Commission ledger" subtitle="Accrued commission entries.">
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2 }}>
          <TextField
            size="small"
            label="Rule ID filter"
            value={ruleId}
            onChange={(e) => {
              setRuleId(e.target.value)
              setPage(1)
            }}
            sx={{ minWidth: 220 }}
          />
        </Stack>
        {summary ? (
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Total accrued for current filters:{' '}
            <strong>{formatINRFromPaise(summary.accruedPaise)}</strong>
          </Typography>
        ) : null}
        {ledgerQuery.isError ? (
          <Alert severity="error">{(ledgerQuery.error as Error).message}</Alert>
        ) : null}
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Occurred</TableCell>
              <TableCell>Rule</TableCell>
              <TableCell>Source</TableCell>
              <TableCell>Basis</TableCell>
              <TableCell>Rate</TableCell>
              <TableCell>Amount</TableCell>
              <TableCell>Agent</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {pagedEntries.map((entry) => (
              <TableRow key={entry.id}>
                <TableCell>{formatDateTimeIN(entry.occurredAt)}</TableCell>
                <TableCell>
                  {entry.ruleCode} v{entry.ruleVersion}
                </TableCell>
                <TableCell>
                  {entry.sourceType}
                  <Typography variant="caption" sx={{ display: 'block' }} color="text.secondary">
                    {entry.sourceId}
                  </Typography>
                </TableCell>
                <TableCell>{formatINRFromPaise(entry.basisAmountPaise)}</TableCell>
                <TableCell>{(entry.rateBps / 100).toFixed(2)}%</TableCell>
                <TableCell>{formatINRFromPaise(entry.amountPaise)}</TableCell>
                <TableCell>
                  {entry.agentId
                    ? (agentNameById.get(entry.agentId) ?? entry.agentId)
                    : '—'}
                </TableCell>
              </TableRow>
            ))}
            {entries.length === 0 && !ledgerQuery.isPending ? (
              <TableRow>
                <TableCell colSpan={7}>
                  <Typography variant="body2" color="text.secondary">
                    No commission ledger entries match the current filters.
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
