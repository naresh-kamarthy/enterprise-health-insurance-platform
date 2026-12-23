import { Alert, Box, Stack, Typography } from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import { listCommissions } from '../finance/api'
import { formatDateTimeIN, formatINRFromPaise } from '@/shared/lib/format'
import { RecordRow, SectionCard, StatusChip } from '@/shared/components/ui'

const ENTRIES_SCROLL_SX = {
  height: { xs: 'auto', md: 300 },
  maxHeight: { xs: 300, md: 'none' },
  overflowY: 'auto',
  pr: 0.5,
  mr: -0.5,
  '&::-webkit-scrollbar': { width: 8 },
  '&::-webkit-scrollbar-thumb': {
    bgcolor: '#d8deea',
    borderRadius: '8px',
    border: '2px solid #ffffff',
  },
  '&::-webkit-scrollbar-track': { bgcolor: 'transparent' },
} as const

function StatTile({ label, value, tint }: { label: string; value: string; tint: string }) {
  return (
    <Box
      sx={{
        flex: 1,
        minWidth: 120,
        border: '1px solid #eef1f6',
        borderRadius: '12px',
        bgcolor: '#f8fafc',
        px: 1.75,
        py: 1.25,
      }}
    >
      <Typography
        sx={{
          fontSize: '0.62rem',
          fontWeight: 700,
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          color: '#98a2b3',
        }}
      >
        {label}
      </Typography>
      <Typography
        sx={{
          fontFamily: '"Sora", Inter, sans-serif',
          fontWeight: 800,
          fontSize: '1.05rem',
          color: tint,
          fontVariantNumeric: 'tabular-nums',
          mt: 0.4,
        }}
      >
        {value}
      </Typography>
    </Box>
  )
}

export function MyCommissionsCard() {
  const query = useQuery({
    queryKey: ['finance', 'commissions', 'me'],
    queryFn: () => listCommissions({ limit: 100 }),
  })

  if (query.isPending) {
    return (
      <SectionCard title="Commission earnings">
        <Typography variant="body2" color="text.secondary">
          Loading commissions…
        </Typography>
      </SectionCard>
    )
  }
  if (query.isError) {
    return (
      <Alert severity="warning">
        {(query.error as Error).message} — commission details are unavailable right now.
      </Alert>
    )
  }

  const { entries, summary } = query.data
  return (
    <SectionCard
      title="Commission earnings"
      subtitle="Commission accrued on the business you enrolled."
    >
      <Stack direction="row" spacing={1.25} sx={{ mb: 2 }}>
        <StatTile label="Accrued" value={formatINRFromPaise(summary.accruedPaise)} tint="#067647" />
        <StatTile label="Paid out" value={formatINRFromPaise(summary.paidPaise)} tint="#101828" />
        {summary.voidPaise > 0 && (
          <StatTile label="Voided" value={formatINRFromPaise(summary.voidPaise)} tint="#b42318" />
        )}
      </Stack>
      {entries.length > 0 ? (
        <Box sx={ENTRIES_SCROLL_SX}>
          <Stack spacing={1}>
            {entries.map((entry) => (
              <RecordRow
                key={entry.id}
                title={`${entry.ruleCode} v${entry.ruleVersion}`}
                chips={<StatusChip status={entry.status} />}
                subtitle={`${entry.sourceType.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())} · ${formatDateTimeIN(entry.occurredAt)}`}
                actions={
                  <Typography
                    sx={{
                      fontFamily: '"Sora", Inter, sans-serif',
                      fontWeight: 700,
                      fontSize: '0.95rem',
                      color: '#067647',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {formatINRFromPaise(entry.amountPaise)}
                  </Typography>
                }
              />
            ))}
          </Stack>
        </Box>
      ) : (
        <Typography variant="body2" color="text.secondary">
          No commission entries yet — they appear once members you enrolled generate
          commissionable events.
        </Typography>
      )}
    </SectionCard>
  )
}
