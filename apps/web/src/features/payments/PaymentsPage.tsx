import {
  Alert,
  Box,
  FormControl,
  InputLabel,
  MenuItem,
  Pagination,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import type { Payment, PaymentStatus } from '@ehim/contracts'
import { useAuthStore } from '../auth/authStore'
import { AppShell } from '@/app/shell/AppShell'
import { formatDateTimeIN, formatINRFromPaise } from '@/shared/lib/format'
import { hasAnyRole, SELF_COVERAGE_ROLES } from '@/app/shell/navigation'
import { AsyncState, SectionCard, StatCard, StatusChip } from '@/shared/components/ui'
import { listPayments } from './api'
import { fetchMemberDirectory } from '../members/api'
import { fetchProducts } from '../products/api'

const ADMIN_ROLES = ['PLATFORM_ADMIN'] as const
const DIRECTORY_ROLES = [
  'PLATFORM_ADMIN',
  'CLAIMS_ANALYST',
  'UNDERWRITER',
  'AGENT',
  'PROVIDER_STAFF',
] as const
const MAX_LOOKUP_IDS = 50

/* v8 ignore next 3 -- payment.reference is required by the contract; fallback is defensive only */
function paymentReference(paymentId: string) {
  return `PAY-${paymentId.slice(-8).toUpperCase()}`
}

const STATUS_OPTIONS: readonly (PaymentStatus | '')[] = [
  '',
  'PENDING',
  'SUCCEEDED',
  'FAILED',
  'CANCELLED',
  'REFUNDED',
]

const DISPLAY_FONT = '"Sora", Inter, sans-serif'

const PAYMENT_ACCENT: Record<PaymentStatus, string> = {
  PENDING: '#d97706',
  SUCCEEDED: '#0f766e',
  FAILED: '#e11d48',
  CANCELLED: '#98a2b3',
  REFUNDED: '#2f4ecb',
}

const PAYMENT_SCROLL_SX = {
  height: { xs: 'auto', md: 560 },
  maxHeight: { xs: 560, md: 'none' },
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

function PaymentCard({
  payment,
  productLabel,
  payerLabel,
}: {
  payment: Payment
  productLabel: string
  payerLabel?: string
}) {
  return (
    <Box
      sx={{
        border: '1px solid #eef1f6',
        borderLeft: `3px solid ${PAYMENT_ACCENT[payment.status]}`,
        borderRadius: '14px',
        bgcolor: '#ffffff',
        px: { xs: 1.75, sm: 2.25 },
        py: 1.75,
        transition: 'border-color 0.16s ease, box-shadow 0.16s ease',
        '&:hover': { borderColor: '#d7deee', boxShadow: '0 10px 24px -20px rgba(16,24,40,0.25)' },
      }}
    >
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1}
        sx={{ justifyContent: 'space-between', alignItems: { sm: 'center' } }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
            <Typography
              sx={{
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                fontWeight: 700,
                fontSize: '0.82rem',
                color: '#101828',
                letterSpacing: '0.02em',
              }}
            >
              {payment.reference || paymentReference(payment.id)}
            </Typography>
            <StatusChip status={payment.status} />
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, fontSize: '0.83rem' }}>
            {productLabel}
            {payerLabel ? ` · ${payerLabel}` : ''} · {payment.provider} ·{' '}
            {formatDateTimeIN(payment.createdAt)}
          </Typography>
          {payment.failureReason && (
            <Typography variant="caption" color="error" sx={{ display: 'block', mt: 0.4, fontSize: '0.74rem' }}>
              {payment.failureReason}
            </Typography>
          )}
        </Box>
        <Typography
          sx={{
            fontFamily: DISPLAY_FONT,
            fontWeight: 800,
            fontSize: '1.1rem',
            color: '#101828',
            fontVariantNumeric: 'tabular-nums',
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          {formatINRFromPaise(payment.amountPaise)}
        </Typography>
      </Stack>
    </Box>
  )
}

export function PaymentsPage() {
  const principal = useAuthStore((state) => state.principal)
  const isAdmin = hasAnyRole(principal, ADMIN_ROLES)
  const isSelfRole = hasAnyRole(principal, SELF_COVERAGE_ROLES)
  const [status, setStatus] = useState<PaymentStatus | ''>('')
  const [coverageId, setCoverageId] = useState('')
  const [historyPage, setHistoryPage] = useState(1)

  const productsQuery = useQuery({
    queryKey: ['products', 'all'],
    queryFn: () => fetchProducts('ALL'),
  })
  const productById = new Map(
    (productsQuery.data ?? []).map((product) => [product.id, product]),
  )

  const paymentsQuery = useQuery({
    queryKey: ['payments', status, coverageId],
    queryFn: () =>
      listPayments({
        limit: 200,
        ...(status ? { status } : {}),
        ...(coverageId.trim() ? { coverageId: coverageId.trim() } : {}),
      }),
  })

  const payments = paymentsQuery.data ?? []
  const HISTORY_PAGE_SIZE = 8
  const historyPageCount = Math.max(1, Math.ceil(payments.length / HISTORY_PAGE_SIZE))
  const safeHistoryPage = Math.min(historyPage, historyPageCount)
  const pagedPayments = payments.slice(
    (safeHistoryPage - 1) * HISTORY_PAGE_SIZE,
    safeHistoryPage * HISTORY_PAGE_SIZE,
  )

  const canLookupMembers = hasAnyRole(principal, DIRECTORY_ROLES)
  const memberIds = canLookupMembers
    ? [...new Set(payments.map((p) => p.memberId))].slice(0, MAX_LOOKUP_IDS)
    : []
  const membersQuery = useQuery({
    queryKey: ['members', 'lookup', memberIds.join(',')],
    queryFn: () => fetchMemberDirectory(memberIds),
    enabled: memberIds.length > 0,
  })
  const memberNameById = new Map(
    (membersQuery.data ?? []).map((member) => [member.id, member.fullName]),
  )
  const payerName = (memberId: string) =>
    memberNameById.get(memberId) ??
    (canLookupMembers ? '—' : (principal?.displayName ?? '—'))

  const succeededTotal = payments
    .filter((p) => p.status === 'SUCCEEDED')
    .reduce((sum, p) => sum + p.amountPaise, 0)
  const pendingCount = payments.filter((p) => p.status === 'PENDING').length
  const failedCount = payments.filter((p) => p.status === 'FAILED').length

  return (
    <AppShell>
      <Stack spacing={3} sx={{ pt: { xs: 2, md: 3 } }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
          <StatCard
            label={isSelfRole ? 'Total paid' : 'Collected'}
            value={formatINRFromPaise(succeededTotal)}
            hint="Succeeded payments in view"
            tone="success"
          />
          <StatCard
            label="Pending"
            value={String(pendingCount)}
            hint="Awaiting provider confirmation"
            tone={pendingCount > 0 ? 'warning' : 'neutral'}
          />
          <StatCard
            label="Failed"
            value={String(failedCount)}
            hint="Declined or errored payments"
            tone={failedCount > 0 ? 'error' : 'neutral'}
          />
        </Stack>

        <SectionCard
          title={isSelfRole ? 'Payment history' : 'Payment records'}
          subtitle={
            isAdmin
              ? 'All payments across members.'
              : 'Your premium payments. Start or retry a payment from Coverage & Renewals.'
          }
          actions={
            <Stack direction="row" spacing={1}>
              <FormControl size="small" sx={{ minWidth: 140 }}>
                <InputLabel>Status</InputLabel>
                <Select
                  label="Status"
                  value={status}
                  onChange={(event) => {
                    setStatus(event.target.value as PaymentStatus | '')
                    setHistoryPage(1)
                  }}
                >
                  {STATUS_OPTIONS.map((option) => (
                    <MenuItem key={option || 'all'} value={option}>
                      {option === '' ? 'All' : option}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              {!isSelfRole && (
                <TextField
                  size="small"
                  label="Coverage ID"
                  value={coverageId}
                  onChange={(event) => setCoverageId(event.target.value)}
                  sx={{ minWidth: 180 }}
                />
              )}
            </Stack>
          }
        >
          <AsyncState
            isPending={paymentsQuery.isPending}
            isError={paymentsQuery.isError}
            error={paymentsQuery.error}
            isEmpty={payments.length === 0}
            emptyTitle="No payments yet"
            emptyDescription="Premium payments you initiate will appear here with live status updates."
          >
            <Box sx={PAYMENT_SCROLL_SX}>
              <Stack spacing={1.25}>
                {pagedPayments.map((payment) => (
                  <PaymentCard
                    key={payment.id}
                    payment={payment}
                    productLabel={(() => {
                      const product = productById.get(payment.productId ?? '')
                      return product ? `${product.name} (${product.code})` : 'Premium payment'
                    })()}
                    payerLabel={isSelfRole ? undefined : payerName(payment.memberId)}
                  />
                ))}
              </Stack>
            </Box>
            {historyPageCount > 1 && (
              <Stack sx={{ alignItems: 'center', mt: 2 }}>
                <Pagination
                  count={historyPageCount}
                  page={safeHistoryPage}
                  onChange={(_event, value) => setHistoryPage(value)}
                  color="primary"
                  shape="rounded"
                />
              </Stack>
            )}
          </AsyncState>

          {paymentsQuery.isError ? (
            <Alert severity="error" sx={{ mt: 2 }}>
              {(paymentsQuery.error as Error).message}
            </Alert>
          ) : null}
        </SectionCard>
      </Stack>
    </AppShell>
  )
}
