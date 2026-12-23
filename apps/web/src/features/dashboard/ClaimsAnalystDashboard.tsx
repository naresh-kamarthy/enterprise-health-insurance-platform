import { Box, Button, Chip, Grid, Stack, Typography } from '@mui/material'
import ChevronRightOutlinedIcon from '@mui/icons-material/ChevronRightOutlined'
import FlagOutlinedIcon from '@mui/icons-material/FlagOutlined'
import GppMaybeOutlinedIcon from '@mui/icons-material/GppMaybeOutlined'
import ManageSearchOutlinedIcon from '@mui/icons-material/ManageSearchOutlined'
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined'
import VerifiedUserOutlinedIcon from '@mui/icons-material/VerifiedUserOutlined'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useAuthStore } from '../auth/authStore'
import { AppShell } from '@/app/shell/AppShell'
import { AsyncState, RecordRow, SectionCard, StatusChip } from '@/shared/components/ui'
import { LiveBadge } from '@/shared/components/LiveBadge'
import { formatDateIN, formatDateTimeIN, formatINRFromPaise } from '@/shared/lib/format'
import type { DashboardData } from './dashboardData'
import { selectAttentionItems } from './dashboardAttention'
import { AttentionCard } from './PolicyholderDashboard'

const DISPLAY_FONT = '"Sora", Inter, sans-serif'

const QUICK_ACTIONS = [
  {
    label: 'Review claims',
    caption: 'Adjudicate claims and prior authorizations',
    icon: ReceiptLongOutlinedIcon,
    path: '/claims',
    tint: { fg: '#2f4ecb', bg: '#eef2ff', ring: '#d3ddfb' },
  },
  {
    label: 'Investigations',
    caption: 'Fraud and document-signal cases',
    icon: ManageSearchOutlinedIcon,
    path: '/investigations',
    tint: { fg: '#b54708', bg: '#fffaeb', ring: '#fedf89' },
  },
  {
    label: 'Automations',
    caption: 'Workflow runs and manual triggers',
    icon: VerifiedUserOutlinedIcon,
    path: '/automations',
    tint: { fg: '#6941c6', bg: '#f5f3ff', ring: '#ddd6fe' },
  },
  {
    label: 'Coverage & renewals',
    caption: 'Member eligibility and renewal pipeline',
    icon: GppMaybeOutlinedIcon,
    path: '/coverage',
    tint: { fg: '#0f766e', bg: '#f0fdfa', ring: '#99f6e4' },
  },
] as const

function ReviewQueue({ d, onNavigate }: { d: DashboardData; onNavigate: (path: string) => void }) {
  // Flagged claims pin to the top — fraud signals need eyes first.
  const items = [
    ...d.claims.map((claim) => ({
      id: `claim-${claim.id}`,
      kind: 'Claim' as const,
      reference: claim.reference,
      status: claim.status,
      createdAt: claim.createdAt,
      flagged: claim.signals.some((signal) => signal.status === 'OPEN'),
      memberId: claim.memberId,
      productId: claim.productId,
      amount: formatINRFromPaise(claim.claimedAmountPaise),
      detail: `service from ${formatDateIN(claim.serviceDateFrom)}`,
    })),
    ...d.priorAuths.map((pa) => ({
      id: `pa-${pa.id}`,
      kind: 'Authorization' as const,
      reference: pa.reference,
      status: pa.status,
      createdAt: pa.createdAt,
      flagged: false,
      memberId: pa.memberId,
      productId: pa.productId,
      amount: pa.requestedAmountPaise !== null ? formatINRFromPaise(pa.requestedAmountPaise) : null,
      detail: `${pa.procedureCode} · service ${formatDateIN(pa.serviceDate)}`,
    })),
  ]
    .filter((item) => ['RECEIVED', 'UNDER_REVIEW', 'SUBMITTED'].includes(item.status))
    .sort((a, b) => Number(b.flagged) - Number(a.flagged) || b.createdAt.localeCompare(a.createdAt))
    .slice(0, 8)

  return (
    <SectionCard
      title="Review queue"
      subtitle="Open claims and prior authorizations — flagged items first."
      actions={
        d.flaggedClaims.length > 0 ? (
          <Chip
            size="small"
            color="error"
            variant="outlined"
            label={`${d.flaggedClaims.length} flagged`}
            icon={<FlagOutlinedIcon sx={{ fontSize: 14 }} />}
            component="button"
            onClick={() => onNavigate('/claims')}
            sx={{ cursor: 'pointer', fontWeight: 700 }}
          />
        ) : undefined
      }
    >
      <AsyncState
        isPending={d.claimsPending || d.paPending}
        isEmpty={items.length === 0}
        emptyTitle="Queue is clear"
        emptyDescription="New claims and prior-authorization requests will appear here for review."
      >
        <Box
          sx={{
            height: { xs: 'auto', md: 480 },
            maxHeight: { xs: 480, md: 'none' },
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
            {items.map((item) => (
              <RecordRow
                key={item.id}
                title={item.reference}
                chips={
                  <>
                    {item.flagged && (
                      <Chip
                        size="small"
                        color="error"
                        label="Fraud signal"
                        icon={<FlagOutlinedIcon sx={{ fontSize: 13 }} />}
                        sx={{ fontWeight: 700 }}
                      />
                    )}
                    <StatusChip status={item.status} />
                    <Chip size="small" variant="outlined" label={item.kind} />
                  </>
                }
                subtitle={`${d.memberText(item.memberId)}${item.productId ? ` · ${d.productLabel(item.productId)}` : ''} · ${item.detail} · received ${formatDateTimeIN(item.createdAt)}`}
                actions={
                  item.amount ? (
                    <Typography
                      sx={{
                        fontFamily: DISPLAY_FONT,
                        fontWeight: 700,
                        fontSize: '0.95rem',
                        color: '#101828',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {item.amount}
                    </Typography>
                  ) : undefined
                }
                onClick={() => onNavigate('/claims')}
              />
            ))}
          </Stack>
        </Box>
      </AsyncState>
    </SectionCard>
  )
}

function InvestigationPulse({ d, onNavigate }: { d: DashboardData; onNavigate: (path: string) => void }) {
  const byStatus = d.openInvestigations.reduce<Record<string, number>>((acc, inv) => {
    acc[inv.status] = (acc[inv.status] ?? 0) + 1
    return acc
  }, {})
  const rows = [
    { label: 'Open', value: byStatus['OPEN'] ?? 0, tint: '#b54708' },
    { label: 'In progress', value: byStatus['IN_PROGRESS'] ?? 0, tint: '#2f4ecb' },
    { label: 'Findings recorded', value: byStatus['FINDINGS_RECORDED'] ?? 0, tint: '#6941c6' },
  ]
  return (
    <SectionCard
      title="Investigations"
      subtitle="Fraud and document-signal cases in flight."
      actions={
        <Button size="small" onClick={() => onNavigate('/investigations')}>
          Open
        </Button>
      }
    >
      <Stack spacing={1.25}>
        {rows.map((row) => (
          <Stack
            key={row.label}
            direction="row"
            sx={{
              alignItems: 'center',
              justifyContent: 'space-between',
              border: '1px solid #eef1f6',
              borderRadius: '12px',
              px: 1.75,
              py: 1.25,
            }}
          >
            <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>
              {row.label}
            </Typography>
            <Typography
              sx={{
                fontFamily: DISPLAY_FONT,
                fontWeight: 800,
                fontSize: '1.05rem',
                color: row.tint,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {row.value}
            </Typography>
          </Stack>
        ))}
        <Typography variant="caption" color="text.secondary">
          {d.openInvestigations.length === 0
            ? 'No investigations in flight.'
            : `${d.openInvestigations.length} investigation${d.openInvestigations.length === 1 ? '' : 's'} need${d.openInvestigations.length === 1 ? 's' : ''} attention.`}
        </Typography>
      </Stack>
    </SectionCard>
  )
}

/**
 * Claims analyst dashboard — a claims-operations workspace led by the
 * adjudication review queue, fraud signals, and investigation oversight.
 * Distinct from the insurer-wide operations composition.
 */
export function ClaimsAnalystDashboard({ d }: { d: DashboardData }) {
  const navigate = useNavigate()
  const principal = useAuthStore((state) => state.principal)

  const [daypart] = useState(() => {
    const hour = new Date().getHours()
    return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  })
  const firstName = principal?.displayName?.split(' ')[0] ?? 'there'

  // Analysts act on claims, authorizations, and investigations — drop
  // catalogue/commission/agent items from the attention queue.
  const attentionItems = selectAttentionItems(d, principal).filter((item) =>
    ['claim-', 'pa-', 'inv-'].some((prefix) => item.id.startsWith(prefix)),
  )

  const heroStats = [
    { label: 'Open claims', value: String(d.openClaims.length) },
    { label: 'Flagged for review', value: String(d.flaggedClaims.length) },
    { label: 'Open authorizations', value: String(d.openPriorAuths.length) },
    { label: 'Investigations', value: String(d.openInvestigations.length) },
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
              Claims adjudication, fraud signals, and investigations — all in one place.
            </Typography>
          </Box>
          <LiveBadge />
        </Stack>

        {/* Workspace hero */}
        <Box
          sx={{
            position: 'relative',
            overflow: 'hidden',
            borderRadius: '20px',
            border: '1px solid rgba(255,255,255,0.08)',
            background: 'linear-gradient(115deg, #0a1430 0%, #1b2f66 52%, #0d3a4d 100%)',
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
              background: 'radial-gradient(circle, rgba(251,113,133,0.22), transparent 65%)',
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
              background: 'radial-gradient(circle, rgba(47,78,203,0.3), transparent 65%)',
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
                    bgcolor: '#34d399',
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
                  Claims desk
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
                Adjudication & fraud review
              </Typography>

              <Typography sx={{ color: 'rgba(255,255,255,0.62)', fontSize: '0.85rem', mt: 0.9 }}>
                Work the claims queue, weigh fraud and document signals, and track investigations —
                every decision stays human-reviewed.
              </Typography>

              <Stack direction="row" spacing={1.25} sx={{ mt: 2.5, flexWrap: 'wrap', rowGap: 1 }}>
                <Button
                  variant="contained"
                  onClick={() => navigate('/claims')}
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
                  Review claims
                </Button>
                <Button
                  variant="outlined"
                  onClick={() => navigate('/investigations')}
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
                  Investigations
                </Button>
              </Stack>
            </Box>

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
          </Stack>
        </Box>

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

        {/* Review queue + right rail */}
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, lg: 8 }}>
            <ReviewQueue d={d} onNavigate={navigate} />
          </Grid>
          <Grid size={{ xs: 12, lg: 4 }}>
            <Stack spacing={2}>
              <AttentionCard
                items={attentionItems}
                onNavigate={navigate}
                subtitle="Claims, authorizations, and investigations that need a decision."
                emptyTitle="All clear"
                emptyDescription="New intake items and investigation updates will appear here."
                fixedHeight={320}
              />
              <InvestigationPulse d={d} onNavigate={navigate} />
            </Stack>
          </Grid>
        </Grid>
      </Stack>
    </AppShell>
  )
}
