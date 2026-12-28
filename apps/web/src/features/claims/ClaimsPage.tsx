import {
  Box,
  Chip,
  Stack,
  Tab,
  Tabs,
  Typography,
} from '@mui/material'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Suspense, useState, type ReactNode } from 'react'
import type { Claim, ClaimCoveredMember, PriorAuthorization } from '@ehim/contracts'
import { AppShell } from '@/app/shell/AppShell'
import { useAuthStore } from '../auth/authStore'
import { formatDateIN, formatDateTimeIN, formatINRFromPaise } from '@/shared/lib/format'
import {
  CLAIM_REVIEW_ROLES,
  CLAIM_SUBMIT_ROLES,
  hasAnyRole,
  MEMBER_DIRECTORY_ROLES,
  PRODUCT_BROWSE_ROLES,
} from '@/app/shell/navigation'
import { useServiceSocket } from '@/shared/lib/useServiceSocket'
import { CLAIMS_REALTIME_URL, CLAIMS_SOCKET_PATH } from './realtime'
import {
  fetchMyClaims,
  fetchMyPriorAuthorizations,
} from './api'
import { fetchProviders } from '../providers/api'
import { fetchProducts } from '../products/api'
import { fetchMemberDirectory } from '../members/api'
import { fetchMyProfile } from '../quotes/api'
import { DocumentsPanel } from './DocumentsPanel'
import { ClaimSignals } from './ClaimSignals'
import { AsyncState, SectionCard, StatusChip } from '@/shared/components/ui'
import { lazyNamed } from '@/shared/lib/lazyNamed'

const DISPLAY_FONT = '"Sora", Inter, sans-serif'

// Intake forms pull in the coverage/provider pickers and date inputs; they
// only render for submit-capable roles on the intake tabs.
const PriorAuthorizationForm = lazyNamed<{ onCreated: () => void }>(
  () => import('./PriorAuthorizationForm'),
  'PriorAuthorizationForm',
)
const ClaimForm = lazyNamed<{ onCreated: () => void }>(
  () => import('./ClaimForm'),
  'ClaimForm',
)
const ReviewQueuePanel = lazyNamed<{ onChanged: () => void }>(
  () => import('./ReviewQueuePanel'),
  'ReviewQueuePanel',
)

const CARD_SX = {
  border: '1px solid #eef1f6',
  borderRadius: '16px',
  bgcolor: '#ffffff',
  p: { xs: 2, sm: 2.5 },
  transition: 'border-color 0.16s ease, box-shadow 0.16s ease',
  '&:hover': { borderColor: '#d7deee', boxShadow: '0 10px 24px -20px rgba(16,24,40,0.25)' },
} as const

const SCROLL_SX = {
  maxHeight: 560,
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

const PA_ACCENT: Record<PriorAuthorization['status'], string> = {
  SUBMITTED: '#2f4ecb',
  UNDER_REVIEW: '#d97706',
  APPROVED: '#0f766e',
  DENIED: '#e11d48',
  WITHDRAWN: '#98a2b3',
}

const PA_STEPS = ['Submitted', 'Under review', 'Decision'] as const

function paActiveIndex(status: PriorAuthorization['status']): number {
  switch (status) {
    case 'SUBMITTED': return 0
    case 'UNDER_REVIEW': return 1
    case 'APPROVED':
    case 'DENIED': return 2
    default: return -1
  }
}

function PaJourney({ status }: { status: PriorAuthorization['status'] }) {
  const active = paActiveIndex(status)
  const decided = status === 'APPROVED' || status === 'DENIED'
  const dotColor = (index: number) => {
    if (index > active) return '#d0d5dd'
    if (decided && index === 2) return status === 'APPROVED' ? '#0f766e' : '#e11d48'
    if (index === active) return PA_ACCENT[status]
    return '#12b76a'
  }
  return (
    <Stack
      direction="row"
      sx={{ alignItems: 'flex-start', mt: 1.75 }}
      role="img"
      aria-label={`Authorization progress: ${status.toLowerCase().replace(/_/g, ' ')}`}
    >
      {PA_STEPS.map((label, index) => (
        <Stack
          key={label}
          direction="row"
          sx={{ alignItems: 'center', flex: index < PA_STEPS.length - 1 ? 1 : '0 0 auto' }}
        >
          <Stack sx={{ alignItems: 'center', minWidth: 0 }}>
            <Box
              sx={{
                width: 10,
                height: 10,
                borderRadius: '50%',
                bgcolor: dotColor(index),
                boxShadow: index === active && !decided ? `0 0 0 4px ${PA_ACCENT[status]}22` : 'none',
                transition: 'background-color 0.2s ease',
              }}
            />
            <Typography
              sx={{
                fontSize: '0.64rem',
                fontWeight: index === active ? 700 : 500,
                color: index <= active ? '#344054' : '#98a2b3',
                mt: 0.5,
                whiteSpace: 'nowrap',
              }}
            >
              {label}
            </Typography>
          </Stack>
          {index < PA_STEPS.length - 1 && (
            <Box
              sx={{
                flex: 1,
                height: 2,
                mx: 1,
                mb: '14px',
                borderRadius: '2px',
                bgcolor: index < active ? '#12b76a' : '#e4e7ec',
              }}
            />
          )}
        </Stack>
      ))}
    </Stack>
  )
}

function PriorAuthCard({ pa, meta }: { pa: PriorAuthorization; meta: ReactNode }) {
  return (
    <Box
      sx={{
        ...CARD_SX,
        borderLeft: `3px solid ${PA_ACCENT[pa.status]}`,
        pl: { xs: 1.75, sm: 2.25 },
      }}
    >
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1}
        sx={{ justifyContent: 'space-between', alignItems: { sm: 'flex-start' } }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
            <Typography
              sx={{
                fontFamily: DISPLAY_FONT,
                fontWeight: 700,
                fontSize: '0.98rem',
                color: '#101828',
                letterSpacing: '-0.01em',
              }}
            >
              {pa.reference}
            </Typography>
            <StatusChip status={pa.status} />
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.6, fontSize: '0.83rem' }}>
            {pa.procedureCode}
            {pa.procedureDescription ? ` — ${pa.procedureDescription}` : ''} · service{' '}
            {formatDateIN(pa.serviceDate)} · submitted {formatDateTimeIN(pa.createdAt)}
          </Typography>
        </Box>
        {pa.requestedAmountPaise !== null && (
          <Typography
            sx={{
              fontFamily: DISPLAY_FONT,
              fontWeight: 800,
              fontSize: '1.05rem',
              color: '#101828',
              fontVariantNumeric: 'tabular-nums',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            {formatINRFromPaise(pa.requestedAmountPaise)}
          </Typography>
        )}
      </Stack>
      <PaJourney status={pa.status} />
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1, fontSize: '0.76rem' }}>
        {meta}
      </Typography>
      <Box sx={{ mt: 1.25, pt: 1.25, borderTop: '1px solid #f1f5f9' }}>
        <DocumentsPanel subjectType="PRIOR_AUTHORIZATION" subjectId={pa.id} />
      </Box>
    </Box>
  )
}

const CLAIM_ACCENT: Record<Claim['status'], string> = {
  RECEIVED: '#2f4ecb',
  UNDER_REVIEW: '#d97706',
  APPROVED: '#0f766e',
  PARTIALLY_APPROVED: '#b45309',
  DENIED: '#e11d48',
  WITHDRAWN: '#98a2b3',
}

function MoneyTile({
  label,
  value,
  accent,
  hint,
}: {
  label: string
  value: string
  accent: string
  hint?: string
}) {
  return (
    <Box
      sx={{
        flex: '1 1 130px',
        minWidth: 0,
        borderRadius: '12px',
        bgcolor: `${accent}0f`,
        border: `1px solid ${accent}1f`,
        px: 1.5,
        py: 1.25,
      }}
    >
      <Typography
        sx={{
          fontSize: '0.62rem',
          fontWeight: 700,
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          color: accent,
        }}
      >
        {label}
      </Typography>
      <Typography
        sx={{
          fontFamily: DISPLAY_FONT,
          fontWeight: 800,
          fontSize: '0.98rem',
          color: '#101828',
          fontVariantNumeric: 'tabular-nums',
          mt: 0.4,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {value}
      </Typography>
      {hint && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontSize: '0.68rem' }}>
          {hint}
        </Typography>
      )}
    </Box>
  )
}

function ClaimCard({ claim, meta }: { claim: Claim; meta: ReactNode }) {
  const openSignals = claim.signals.filter((signal) => signal.status === 'OPEN')
  const accent = CLAIM_ACCENT[claim.status]
  const yourShare =
    claim.deductiblePaise !== null && claim.copayPaise !== null
      ? claim.deductiblePaise + claim.copayPaise
      : null
  return (
    <Box
      sx={{
        ...CARD_SX,
        borderTop: `3px solid ${accent}`,
        pt: { xs: 1.75, sm: 2.25 },
      }}
    >
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1}
        sx={{ justifyContent: 'space-between', alignItems: { sm: 'flex-start' } }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
            <Typography
              sx={{
                fontFamily: DISPLAY_FONT,
                fontWeight: 700,
                fontSize: '0.98rem',
                color: '#101828',
                letterSpacing: '-0.01em',
              }}
            >
              {claim.reference}
            </Typography>
            <StatusChip status={claim.status} />
            {claim.decisionSource === 'AUTOMATION' && (
              <Chip
                size="small"
                variant="outlined"
                color="info"
                label="Auto-decided"
                title={
                  claim.autoAdjudication
                    ? `${claim.autoAdjudication.outcome}: ${claim.autoAdjudication.reasons.join('; ')}`
                    : undefined
                }
              />
            )}
            {openSignals.map((signal) => (
              <Chip
                key={signal.id}
                size="small"
                variant="outlined"
                color="warning"
                label={signal.type}
                title={signal.detail}
              />
            ))}
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.6, fontSize: '0.83rem' }}>
            Service {formatDateIN(claim.serviceDateFrom)}
            {claim.serviceDateTo ? ` – ${formatDateIN(claim.serviceDateTo)}` : ''} · received{' '}
            {formatDateTimeIN(claim.createdAt)}
          </Typography>
        </Box>
      </Stack>

      <Stack direction="row" spacing={1} sx={{ mt: 1.75, flexWrap: 'wrap', rowGap: 1 }}>
        <MoneyTile label="Claimed" value={formatINRFromPaise(claim.claimedAmountPaise)} accent="#2f4ecb" />
        <MoneyTile
          label="Approved"
          value={claim.approvedAmountPaise !== null ? formatINRFromPaise(claim.approvedAmountPaise) : '—'}
          accent="#0f766e"
        />
        <MoneyTile
          label="Insurer pays"
          value={claim.payableAmountPaise !== null ? formatINRFromPaise(claim.payableAmountPaise) : '—'}
          accent="#101828"
        />
        {yourShare !== null && (
          <MoneyTile
            label="Your share"
            value={formatINRFromPaise(yourShare)}
            accent="#d97706"
            hint="deductible + copay"
          />
        )}
      </Stack>

      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.25, fontSize: '0.76rem' }}>
        {meta}
        {claim.procedureCodes.length > 0 && ` · ${claim.procedureCodes.join(', ')}`}
        {claim.autoAdjudication && (
          <>
            {' · auto-adjudication '}
            {claim.autoAdjudication.outcome.replace(/_/g, ' ').toLowerCase()}
            {' ('}
            {formatDateTimeIN(claim.autoAdjudication.decidedAt)}
            {')'}
          </>
        )}
      </Typography>

      <Box sx={{ mt: 1.25, pt: 1.25, borderTop: '1px solid #f1f5f9' }}>
          <ClaimSignals signals={claim.signals} />
          <DocumentsPanel subjectType="CLAIM" subjectId={claim.id} />
      </Box>
    </Box>
  )
}

export function ClaimsPage() {
  const principal = useAuthStore((state) => state.principal)
  const accessToken = useAuthStore((state) => state.accessToken)
  const isProviderStaffRole = hasAnyRole(principal, ['PROVIDER_STAFF'])
  const isAgentRole =
    hasAnyRole(principal, ['AGENT']) && !hasAnyRole(principal, ['PLATFORM_ADMIN'])
  const canSubmit = hasAnyRole(principal, CLAIM_SUBMIT_ROLES)
  const canReview = hasAnyRole(principal, CLAIM_REVIEW_ROLES)
  const queryClient = useQueryClient()
  // Review-only roles (claims analysts) land on the adjudication queue;
  // submit-capable roles start on intake.
  const [tab, setTab] = useState(() => (canReview && !canSubmit ? 2 : 0))

  const paQuery = useQuery({
    queryKey: ['prior-authorizations'],
    queryFn: fetchMyPriorAuthorizations,
  })
  const claimsQuery = useQuery({
    queryKey: ['claims'],
    queryFn: fetchMyClaims,
  })
  const canBrowseProviders = hasAnyRole(principal, [
    'POLICYHOLDER',
    'PROVIDER_STAFF',
    'AGENT',
    'UNDERWRITER',
    'CLAIMS_ANALYST',
    'PLATFORM_ADMIN',
  ])
  const providersQuery = useQuery({
    queryKey: ['providers', 'all'],
    queryFn: () => fetchProviders('ALL'),
    enabled: canBrowseProviders,
  })

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['prior-authorizations'] })
    void queryClient.invalidateQueries({ queryKey: ['claims'] })
    void queryClient.invalidateQueries({ queryKey: ['review-queue'] })
  }

  const priorAuthorizations = paQuery.data ?? []
  const claims = claimsQuery.data ?? []
  const providerNameById = new Map(
    (providersQuery.data ?? []).map((provider) => [provider.id, provider.name]),
  )

  const canBrowseProducts = hasAnyRole(principal, [...PRODUCT_BROWSE_ROLES])
  const productsQuery = useQuery({
    queryKey: ['products', 'all'],
    queryFn: () => fetchProducts('ALL'),
    enabled: canBrowseProducts,
  })
  const productLabelById = new Map(
    (productsQuery.data ?? []).map((product) => [
      product.id,
      `${product.name} (${product.code})`,
    ]),
  )

  const intakeMemberIds = [
    ...new Set(
      [...priorAuthorizations.map((pa) => pa.memberId), ...claims.map((claim) => claim.memberId)].sort(),
    ),
  ]
  const canLookupMembers = hasAnyRole(principal, [...MEMBER_DIRECTORY_ROLES])
  const membersQuery = useQuery({
    queryKey: ['member-directory', 'claims-intake', intakeMemberIds.join(',')],
    queryFn: () => fetchMemberDirectory(intakeMemberIds),
    enabled: canLookupMembers && intakeMemberIds.length > 0,
  })
  const profileQuery = useQuery({
    queryKey: ['member-profile', 'me'],
    queryFn: fetchMyProfile,
    enabled: !canLookupMembers,
  })
  const memberNameById = new Map<string, string>()
  for (const member of membersQuery.data ?? []) {
    memberNameById.set(member.id, member.fullName)
  }
  if (profileQuery.data) {
    memberNameById.set(profileQuery.data.id, profileQuery.data.fullName)
  }

  const intakeMeta = ({
    memberId,
    productId,
    productName,
    providerId,
    providerName,
    coveredMember,
  }: {
    memberId: string
    productId: string | null
    productName: string | null
    providerId: string | null
    providerName: string | null
    coveredMember: ClaimCoveredMember | null
  }) => (
    <>
      {isProviderStaffRole ? 'Policyholder' : isAgentRole ? 'Client' : 'Member'}:{' '}
      {memberNameById.get(memberId) ?? memberId}
      {coveredMember &&
        ` · Patient: ${coveredMember.fullName} (${coveredMember.relationship.toLowerCase()})`}
      {providerId && ` · ${providerName ?? providerNameById.get(providerId) ?? providerId}`}
      {productId && ` · ${productName ?? productLabelById.get(productId) ?? productId}`}
    </>
  )

  const subscriptionKey = [
    ...priorAuthorizations.map((pa) => `priorAuthorization:${pa.id}`),
    ...claims.map((claim) => `claim:${claim.id}`),
  ]
    .sort()
    .join('|')

  // Live status updates over the claims-service socket; the REST queries
  // above remain the recovery path when the socket is unavailable.
  useServiceSocket({
    socketUrl: CLAIMS_REALTIME_URL,
    socketPath: CLAIMS_SOCKET_PATH,
    accessToken,
    enabled: subscriptionKey !== '',
    subscriptionKey,
    eventName: 'intake.update',
    onConnect: (socket) => {
      for (const entry of subscriptionKey.split('|')) {
        const [kind, id] = entry.split(':', 2)
        socket.emit('subscribe', { kind, id })
      }
    },
    invalidateQueries: [['prior-authorizations'], ['claims'], ['review-queue']],
  })

  return (
    <AppShell>
      <Stack spacing={3} sx={{ pt: { xs: 2, md: 3 } }}>
        <Tabs value={tab} onChange={(_event, value: number) => setTab(value)}>
          <Tab label={`Prior authorizations (${priorAuthorizations.length})`} />
          <Tab label={`Claims (${claims.length})`} />
          {canReview && <Tab label="Review queue" />}
        </Tabs>

        {tab === 0 && (
          <Stack spacing={3}>
            {canSubmit && (
              <Suspense fallback={null}>
                <PriorAuthorizationForm onCreated={refresh} />
              </Suspense>
            )}
            <SectionCard title="Prior-authorization requests">
              <AsyncState
                isPending={paQuery.isPending}
                isError={paQuery.isError}
                error={paQuery.error}
                isEmpty={priorAuthorizations.length === 0}
                emptyTitle="No prior authorizations yet"
                emptyDescription="Submitted requests will appear here with live status updates."
              >
                <Box sx={SCROLL_SX}>
                  <Stack spacing={1.5}>
                    {priorAuthorizations.map((pa) => (
                      <PriorAuthCard key={pa.id} pa={pa} meta={intakeMeta(pa)} />
                    ))}
                  </Stack>
                </Box>
              </AsyncState>
            </SectionCard>
          </Stack>
        )}

        {tab === 1 && (
          <Stack spacing={3}>
            {canSubmit && (
              <Suspense fallback={null}>
                <ClaimForm onCreated={refresh} />
              </Suspense>
            )}
            <SectionCard title="Medical claims">
              <AsyncState
                isPending={claimsQuery.isPending}
                isError={claimsQuery.isError}
                error={claimsQuery.error}
                isEmpty={claims.length === 0}
                emptyTitle="No claims yet"
                emptyDescription="Registered claims will appear here with adjudication status."
              >
                <Box sx={SCROLL_SX}>
                  <Stack spacing={1.5}>
                    {claims.map((claim) => (
                      <ClaimCard key={claim.id} claim={claim} meta={intakeMeta(claim)} />
                    ))}
                  </Stack>
                </Box>
              </AsyncState>
            </SectionCard>
          </Stack>
        )}

        {canReview && tab === 2 && (
          <Suspense fallback={null}>
            <ReviewQueuePanel onChanged={refresh} />
          </Suspense>
        )}
      </Stack>
    </AppShell>
  )
}
