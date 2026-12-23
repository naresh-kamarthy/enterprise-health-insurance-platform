import { Box, Button, Chip, Grid, Skeleton, Stack, Typography } from '@mui/material'
import CalculateOutlinedIcon from '@mui/icons-material/CalculateOutlined'
import ChevronRightOutlinedIcon from '@mui/icons-material/ChevronRightOutlined'
import MedicalServicesOutlinedIcon from '@mui/icons-material/MedicalServicesOutlined'
import RequestQuoteOutlinedIcon from '@mui/icons-material/RequestQuoteOutlined'
import VerifiedUserOutlinedIcon from '@mui/icons-material/VerifiedUserOutlined'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import type { AgentStatus } from '@ehim/contracts'
import { useAuthStore } from '../auth/authStore'
import { AppShell } from '@/app/shell/AppShell'
import { getMyAgent } from '../agents/api'
import { listCommissions } from '../finance/api'
import { coverageTypeLabel, formatDateIN, formatDateTimeIN, formatINRFromPaise } from '@/shared/lib/format'
import { AsyncState, RecordRow, SectionCard, StatusChip } from '@/shared/components/ui'
import { LiveBadge } from '@/shared/components/LiveBadge'
import type { DashboardData } from './dashboardData'
import { LIVE_REFETCH_MS } from './dashboardData'
import { selectAttentionItems } from './dashboardAttention'
import { AttentionCard } from './PolicyholderDashboard'

const DISPLAY_FONT = '"Sora", Inter, sans-serif'

const AGENT_STATUS_META: Record<AgentStatus, { label: string; dot: string }> = {
  ACTIVE: { label: 'Active', dot: '#34d399' },
  PENDING: { label: 'Pending approval', dot: '#fcd34d' },
  SUSPENDED: { label: 'Suspended', dot: '#fda4af' },
  TERMINATED: { label: 'Terminated', dot: '#cbd5e1' },
}

const QUICK_ACTIONS = [
  {
    label: 'New quote',
    caption: 'Price a plan for an assigned member',
    icon: RequestQuoteOutlinedIcon,
    path: '/quotes',
    tint: { fg: '#2f4ecb', bg: '#eef2ff', ring: '#d3ddfb' },
  },
  {
    label: 'File a claim',
    caption: 'Submit a claim for a covered member',
    icon: MedicalServicesOutlinedIcon,
    path: '/claims',
    tint: { fg: '#0f766e', bg: '#f0fdfa', ring: '#99f6e4' },
  },
  {
    label: 'Coverage & renewals',
    caption: 'Verify eligibility and track renewals',
    icon: VerifiedUserOutlinedIcon,
    path: '/coverage',
    tint: { fg: '#b54708', bg: '#fffaeb', ring: '#fedf89' },
  },
  {
    label: 'Product catalogue',
    caption: 'Plans you can quote and enroll',
    icon: CalculateOutlinedIcon,
    path: '/products',
    tint: { fg: '#6941c6', bg: '#f5f3ff', ring: '#ddd6fe' },
  },
] as const

const SCROLL_SX = {
  height: { md: 460 },
  maxHeight: 460,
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

function quoteMemberNames(quote: { members: { fullName: string }[] }): string {
  const names = quote.members.map((member) => member.fullName)
  if (names.length <= 2) return names.join(', ')
  return `${names.slice(0, 2).join(', ')} +${names.length - 2}`
}

function QuotesFeed({
  d,
  onNavigate,
}: {
  d: DashboardData
  onNavigate: (path: string) => void
}) {
  const quotes = [...(d.quotesData ?? [])]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 8)

  return (
    <SectionCard
      title="Recent quotes"
      subtitle="Premiums you've generated for your book of business."
      actions={
        quotes.length > 0 ? (
          <Chip
            size="small"
            color="primary"
            variant="outlined"
            label={`${quotes.length} recent`}
            component="button"
            onClick={() => onNavigate('/quotes')}
            sx={{ cursor: 'pointer' }}
          />
        ) : undefined
      }
    >
      <AsyncState
        isPending={d.quotesPending}
        isEmpty={quotes.length === 0}
        emptyTitle="No quotes yet"
        emptyDescription="Quotes you generate for assigned members will appear here."
      >
        <Box sx={SCROLL_SX}>
          <Stack spacing={1.25}>
            {quotes.map((quote) => (
              <RecordRow
                key={quote.id}
                title={quote.productName ?? d.productLabel(quote.productId)}
                chips={
                  <>
                    <StatusChip status={quote.status} />
                    <Chip
                      size="small"
                      variant="outlined"
                      label={coverageTypeLabel(quote.coverageType)}
                    />
                    {quote.underwritingStatus !== 'NOT_REQUIRED' && (
                      <Chip
                        size="small"
                        variant="outlined"
                        color={
                          quote.underwritingStatus === 'APPROVED'
                            ? 'success'
                            : quote.underwritingStatus === 'DECLINED'
                              ? 'error'
                              : 'warning'
                        }
                        label={`UW: ${quote.underwritingStatus.toLowerCase().replace('_', ' ')}`}
                      />
                    )}
                  </>
                }
                subtitle={`for ${quoteMemberNames(quote)} · v${quote.planVersion} · ${
                  quote.members.length
                } member${quote.members.length === 1 ? '' : 's'} · expires ${formatDateIN(
                  quote.expiresAt.slice(0, 10),
                )} · created ${formatDateTimeIN(quote.createdAt)}`}
                actions={
                  <Typography
                    variant="body2"
                    sx={{
                      fontWeight: 750,
                      color: '#101828',
                      fontVariantNumeric: 'tabular-nums',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {formatINRFromPaise(quote.premium.totalPremiumPaise)}
                  </Typography>
                }
                onClick={() => onNavigate('/quotes')}
              />
            ))}
          </Stack>
        </Box>
      </AsyncState>
    </SectionCard>
  )
}

function EarningsCard() {
  const commissionsQuery = useQuery({
    queryKey: ['finance', 'commissions', 'me'],
    queryFn: () => listCommissions({ limit: 100 }),
    refetchInterval: LIVE_REFETCH_MS,
  })
  const data = commissionsQuery.data
  const entries = [...(data?.entries ?? [])]
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
    .slice(0, 6)

  return (
    <SectionCard title="Commission earnings" subtitle="Accrued on business you enrolled.">
      {commissionsQuery.isPending ? (
        <Typography variant="body2" color="text.secondary">
          Loading earnings…
        </Typography>
      ) : commissionsQuery.isError ? (
        <Typography variant="body2" color="text.secondary">
          Earnings are unavailable right now.
        </Typography>
      ) : (
        <>
          <Grid container spacing={1.5} sx={{ mb: 2 }}>
            {[
              { label: 'Accrued', value: data?.summary.accruedPaise ?? 0, tint: { fg: '#067647', bg: '#ecfdf5', ring: '#b7ead5' } },
              { label: 'Paid out', value: data?.summary.paidPaise ?? 0, tint: { fg: '#101828', bg: '#f8fafc', ring: '#e4e7ec' } },
            ].map((stat) => (
              <Grid key={stat.label} size={{ xs: 6 }}>
                <Box
                  sx={{
                    p: 1.5,
                    borderRadius: '12px',
                    bgcolor: stat.tint.bg,
                    border: `1px solid ${stat.tint.ring}`,
                  }}
                >
                  <Typography
                    sx={{
                      fontFamily: DISPLAY_FONT,
                      fontWeight: 800,
                      fontSize: '1.15rem',
                      color: stat.tint.fg,
                      fontVariantNumeric: 'tabular-nums',
                      lineHeight: 1.1,
                    }}
                  >
                    {formatINRFromPaise(stat.value)}
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{ fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: stat.tint.fg, opacity: 0.75 }}
                  >
                    {stat.label}
                  </Typography>
                </Box>
              </Grid>
            ))}
          </Grid>

          {entries.length === 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.83rem' }}>
              No commission entries yet — they appear once members you enrolled generate
              commissionable events.
            </Typography>
          ) : (
            <Box
              sx={{
                height: 300,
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
                {entries.map((entry) => (
                  <RecordRow
                    key={entry.id}
                    title={`${entry.ruleCode} v${entry.ruleVersion}`}
                    chips={<StatusChip status={entry.status} />}
                    subtitle={`${entry.sourceType.replace(/_/g, ' ').toLowerCase()} · ${formatDateTimeIN(entry.occurredAt)}`}
                    actions={
                      <Typography
                        variant="body2"
                        sx={{
                          fontWeight: 750,
                          color: '#101828',
                          fontVariantNumeric: 'tabular-nums',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {formatINRFromPaise(entry.amountPaise)}
                      </Typography>
                    }
                  />
                ))}
              </Stack>
            </Box>
          )}
        </>
      )}
    </SectionCard>
  )
}

/**
 * Agent dashboard — a sales workspace led by the agent's license/book hero,
 * quote quick actions, the recent-quotes feed, and commission earnings.
 * Distinct from the member, provider, and insurer operations compositions.
 */
export function AgentDashboard({ d }: { d: DashboardData }) {
  const navigate = useNavigate()
  const principal = useAuthStore((state) => state.principal)

  const [daypart] = useState(() => {
    const hour = new Date().getHours()
    return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  })
  const firstName = principal?.displayName?.split(' ')[0] ?? 'there'

  const agentQuery = useQuery({
    queryKey: ['agents', 'me'],
    queryFn: getMyAgent,
    refetchInterval: LIVE_REFETCH_MS,
  })
  const agent = agentQuery.data ?? null

  // Agents can't approve other agents or publish catalogue drafts — drop
  // those attention items even though the nav technically allows the pages.
  const attentionItems = selectAttentionItems(d, principal).filter(
    (item) => item.path !== '/agents' && item.path !== '/finance' && item.status !== 'DRAFT',
  )

  const pipelineCount = d.openClaims.length + d.openPriorAuths.length
  const heroStats = [
    ...(agent ? [{ label: 'Assigned members', value: String(agent.assignedMemberIds.length) }] : []),
    { label: 'Open quotes', value: String(d.openQuotes.length) },
    { label: 'Claims in pipeline', value: String(pipelineCount) },
    { label: 'Due renewals', value: String(d.dueRenewals.length) },
  ]

  return (
    <AppShell>
      <Stack spacing={2.5} sx={{ pt: { xs: 1.5, md: 2.5 } }}>
        {/* Compact greeting */}
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={1}
          sx={{ alignItems: { sm: 'center' }, justifyContent: 'space-between' }}
        >
          <Box>
            <Typography
              variant="h5"
              component="h1"
              sx={{
                fontFamily: DISPLAY_FONT,
                fontWeight: 800,
                color: '#101828',
                fontSize: { xs: '1.45rem', md: '1.65rem' },
                letterSpacing: '-0.03em',
                lineHeight: 1.15,
              }}
            >
              {daypart}, {firstName}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.4, fontSize: '0.88rem' }}>
              Your quotes, book of business, renewals, and earnings — all in one place.
            </Typography>
          </Box>
          <LiveBadge />
        </Stack>

        {/* Agent hero */}
        {agentQuery.isPending ? (
          <Skeleton variant="rounded" height={200} sx={{ borderRadius: '20px' }} />
        ) : (
          <Box
            sx={{
              position: 'relative',
              overflow: 'hidden',
              borderRadius: '20px',
              border: '1px solid rgba(255,255,255,0.08)',
              background: 'linear-gradient(115deg, #0a1430 0%, #1b2f66 52%, #14324a 100%)',
              p: { xs: 2.5, md: 3.5 },
            }}
          >
            <Box
              sx={{
                position: 'absolute',
                top: -90,
                right: -60,
                width: 320,
                height: 320,
                borderRadius: '50%',
                background: 'radial-gradient(circle, rgba(47,78,203,0.28), transparent 65%)',
                filter: 'blur(10px)',
                pointerEvents: 'none',
              }}
            />
            <Box
              sx={{
                position: 'absolute',
                bottom: -110,
                left: '30%',
                width: 300,
                height: 300,
                borderRadius: '50%',
                background: 'radial-gradient(circle, rgba(15,118,110,0.22), transparent 65%)',
                filter: 'blur(10px)',
                pointerEvents: 'none',
              }}
            />

            <Stack
              direction={{ xs: 'column', md: 'row' }}
              spacing={3}
              sx={{ position: 'relative', alignItems: { md: 'center' }, justifyContent: 'space-between' }}
            >
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1.25 }}>
                  <Box
                    sx={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      flexShrink: 0,
                      bgcolor: agent ? AGENT_STATUS_META[agent.status].dot : '#93c5fd',
                      boxShadow: '0 0 0 4px rgba(255,255,255,0.08)',
                    }}
                  />
                  <Typography
                    sx={{
                      color: 'rgba(255,255,255,0.65)',
                      fontSize: '0.68rem',
                      fontWeight: 800,
                      letterSpacing: '0.14em',
                      textTransform: 'uppercase',
                    }}
                  >
                    {agent
                      ? `Licensed agent · ${AGENT_STATUS_META[agent.status].label}`
                      : 'Agent workspace'}
                  </Typography>
                </Stack>

                <Typography
                  sx={{
                    fontFamily: DISPLAY_FONT,
                    color: '#ffffff',
                    fontWeight: 800,
                    fontSize: { xs: '1.4rem', md: '1.75rem' },
                    letterSpacing: '-0.03em',
                    lineHeight: 1.15,
                  }}
                >
                  {agent?.fullName ?? principal?.displayName ?? firstName}
                </Typography>

                <Typography sx={{ color: 'rgba(255,255,255,0.62)', fontSize: '0.85rem', mt: 0.9 }}>
                  {agent
                    ? `${agent.reference}${agent.territory ? ` · ${agent.territory}` : ''} · License ${agent.licenseNumber}${
                        agent.licenseExpiry ? ` (expires ${formatDateIN(agent.licenseExpiry)})` : ''
                      }`
                    : 'Quotes, renewals, and claims for your book of business.'}
                </Typography>

                {agent?.licenseExpired && (
                  <Typography sx={{ color: '#fda4af', fontSize: '0.8rem', mt: 0.75, fontWeight: 600 }}>
                    Your license has expired — renew it to keep quoting and assigning members.
                  </Typography>
                )}
                {!agent && agentQuery.isError && (
                  <Typography sx={{ color: '#fda4af', fontSize: '0.8rem', mt: 0.75, fontWeight: 600 }}>
                    Agent profile unavailable — quoting features may be limited until your
                    profile is linked. Contact your platform administrator.
                  </Typography>
                )}

                <Stack direction="row" spacing={1.25} sx={{ mt: 2.5, flexWrap: 'wrap', rowGap: 1 }}>
                  <Button
                    variant="contained"
                    onClick={() => navigate('/quotes')}
                    sx={{
                      bgcolor: '#ffffff',
                      backgroundImage: 'none',
                      color: '#101a3d',
                      fontWeight: 700,
                      borderRadius: '10px',
                      px: 2.5,
                      '&:hover': { bgcolor: '#eef2ff', backgroundImage: 'none' },
                    }}
                  >
                    New quote
                  </Button>
                  <Button
                    variant="outlined"
                    onClick={() => navigate('/agents')}
                    sx={{
                      color: '#ffffff',
                      bgcolor: 'transparent',
                      borderColor: 'rgba(255,255,255,0.35)',
                      fontWeight: 700,
                      borderRadius: '10px',
                      px: 2.5,
                      '&:hover': {
                        color: '#ffffff',
                        bgcolor: 'rgba(255,255,255,0.1)',
                        borderColor: 'rgba(255,255,255,0.6)',
                      },
                    }}
                  >
                    Agent profile
                  </Button>
                </Stack>
              </Box>

              {heroStats.length > 0 && (
                <Stack
                  spacing={0}
                  sx={{
                    flexShrink: 0,
                    minWidth: { xs: '100%', md: 200 },
                    borderLeft: { xs: 'none', md: '1px solid rgba(255,255,255,0.1)' },
                    pl: { xs: 0, md: 3 },
                    pt: { xs: 2, md: 0 },
                    borderTop: { xs: '1px solid rgba(255,255,255,0.1)', md: 'none' },
                  }}
                >
                  {heroStats.map((stat, index) => (
                    <Box
                      key={stat.label}
                      sx={{
                        py: 1.25,
                        borderTop: index === 0 ? 'none' : '1px solid rgba(255,255,255,0.08)',
                      }}
                    >
                      <Typography
                        sx={{
                          color: '#ffffff',
                          fontFamily: DISPLAY_FONT,
                          fontWeight: 800,
                          fontSize: '1.25rem',
                          fontVariantNumeric: 'tabular-nums',
                          lineHeight: 1.1,
                        }}
                      >
                        {stat.value}
                      </Typography>
                      <Typography
                        sx={{
                          color: 'rgba(255,255,255,0.5)',
                          fontSize: '0.66rem',
                          fontWeight: 700,
                          letterSpacing: '0.08em',
                          textTransform: 'uppercase',
                          mt: 0.4,
                        }}
                      >
                        {stat.label}
                      </Typography>
                    </Box>
                  ))}
                </Stack>
              )}
            </Stack>
          </Box>
        )}

        {/* Quick actions */}
        <Grid container spacing={2}>
          {QUICK_ACTIONS.map((action) => {
            const Icon = action.icon
            return (
              <Grid key={action.label} size={{ xs: 12, sm: 6, lg: 3 }}>
                <RecordRow
                  leading={
                    <Box
                      sx={{
                        width: 38,
                        height: 38,
                        borderRadius: '11px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        color: action.tint.fg,
                        bgcolor: action.tint.bg,
                        border: `1px solid ${action.tint.ring}`,
                      }}
                    >
                      <Icon sx={{ fontSize: 19 }} />
                    </Box>
                  }
                  title={action.label}
                  subtitle={action.caption}
                  actions={<ChevronRightOutlinedIcon sx={{ fontSize: 17, color: '#98a2b3' }} />}
                  onClick={() => navigate(action.path)}
                  sx={{ height: '100%' }}
                />
              </Grid>
            )
          })}
        </Grid>

        {/* Quotes feed + earnings/attention rail */}
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, lg: 8 }}>
            <QuotesFeed d={d} onNavigate={navigate} />
          </Grid>
          <Grid size={{ xs: 12, lg: 4 }}>
            <Stack spacing={2.5}>
              <EarningsCard />
              <AttentionCard
                items={attentionItems}
                onNavigate={navigate}
                subtitle="Quotes, renewals, and claims that need a follow-up."
                emptyTitle="All clear"
                emptyDescription="Open quotes, renewal notices, and claims updates will appear here."
                fixedHeight={320}
              />
            </Stack>
          </Grid>
        </Grid>
      </Stack>
    </AppShell>
  )
}
