import { Box, Chip, Stack, Typography } from '@mui/material'
import { useState } from 'react'
import type { Quote, QuoteStatus } from '@ehim/contracts'
import { coverageTypeLabel, formatINRFromPaise } from '@/shared/lib/format'
import { AsyncState, RecordRow, SectionCard, StatusChip } from '@/shared/components/ui'

const STATUS_FILTERS: readonly (QuoteStatus | 'ALL')[] = [
  'ALL',
  'QUOTED',
  'ACCEPTED',
  'EXPIRED',
  'WITHDRAWN',
]

const FILTER_LABELS: Record<QuoteStatus | 'ALL', string> = {
  ALL: 'All',
  QUOTED: 'Quoted',
  ACCEPTED: 'Accepted',
  EXPIRED: 'Expired',
  WITHDRAWN: 'Withdrawn',
}

export function QuoteHistoryCard({
  quotes,
  isPending,
  isError,
  error,
  isAdmin,
  subtitle,
  ownAgentName,
  filterable = false,
  productLabel,
  memberLabel,
  viewQuoteId,
  onSelect,
}: {
  quotes: Quote[]
  isPending: boolean
  isError: boolean
  error: unknown
  isAdmin: boolean
  subtitle?: string
  ownAgentName?: string
  filterable?: boolean
  productLabel: (quote: Quote) => string
  memberLabel: (quote: Quote) => string
  viewQuoteId: string | null
  onSelect: (quoteId: string) => void
}) {
  const [statusFilter, setStatusFilter] = useState<QuoteStatus | 'ALL'>('ALL')
  const filteredQuotes =
    filterable && statusFilter !== 'ALL'
      ? quotes.filter((quote) => quote.status === statusFilter)
      : quotes

  return (
    <SectionCard
      title="Quote history"
      subtitle={isAdmin ? 'All quotes across members and agents' : subtitle}
    >
      {filterable && quotes.length > 0 && (
        <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', mb: 2 }}>
          {STATUS_FILTERS.map((status) => {
            const count =
              status === 'ALL' ? quotes.length : quotes.filter((q) => q.status === status).length
            const active = statusFilter === status
            return (
              <Chip
                key={status}
                size="small"
                label={`${FILTER_LABELS[status]} · ${count}`}
                onClick={() => setStatusFilter(status)}
                color={active ? 'primary' : 'default'}
                variant={active ? 'filled' : 'outlined'}
                sx={{ fontWeight: 700, cursor: 'pointer' }}
              />
            )
          })}
        </Stack>
      )}
      <AsyncState
        isPending={isPending}
        isError={isError}
        error={error}
        isEmpty={filteredQuotes.length === 0}
        emptyTitle={
          filterable && statusFilter !== 'ALL' && quotes.length > 0
            ? 'No quotes with this status'
            : 'No quotes yet'
        }
        emptyDescription={
          isAdmin
            ? 'Quotes created by members and agents will appear here.'
            : 'Quotes you generate will appear here.'
        }
      >
        <Box
          sx={{
            height: { md: 520 },
            maxHeight: 520,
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
          }}
        >
          <Stack spacing={1.25}>
            {filteredQuotes.map((quote) => {
              const selected = viewQuoteId === quote.id
              return (
                <RecordRow
                  key={quote.id}
                  title={productLabel(quote)}
                  chips={
                    <>
                      <StatusChip status={quote.status} />
                      <Chip
                        size="small"
                        variant="outlined"
                        label={coverageTypeLabel(quote.coverageType)}
                      />
                    </>
                  }
                  subtitle={`for ${memberLabel(quote)} · v${quote.planVersion} · ${
                    quote.members.length
                  } member${quote.members.length === 1 ? '' : 's'}${
                    quote.agentName && quote.agentName !== ownAgentName
                      ? ` · via ${quote.agentName}`
                      : ''
                  } · expires ${new Date(quote.expiresAt).toLocaleDateString('en-IN')}`}
                  actions={
                    <Typography
                      variant="body2"
                      sx={{ fontWeight: 750, color: '#101828', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}
                    >
                      {formatINRFromPaise(quote.premium.totalPremiumPaise)}
                    </Typography>
                  }
                  onClick={() => onSelect(quote.id)}
                  sx={
                    selected
                      ? {
                          borderColor: '#2f4ecb',
                          boxShadow: '0 0 0 1px #2f4ecb, 0 8px 20px -14px rgba(47,78,203,0.4)',
                        }
                      : undefined
                  }
                />
              )
            })}
          </Stack>
        </Box>
      </AsyncState>
    </SectionCard>
  )
}
