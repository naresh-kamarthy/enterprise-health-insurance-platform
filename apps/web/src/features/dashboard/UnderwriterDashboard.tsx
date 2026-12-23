import { Box, Button, Chip, Grid, Stack, Typography } from '@mui/material'
import ChevronRightOutlinedIcon from '@mui/icons-material/ChevronRightOutlined'
import HealthAndSafetyOutlinedIcon from '@mui/icons-material/HealthAndSafetyOutlined'
import ManageSearchOutlinedIcon from '@mui/icons-material/ManageSearchOutlined'
import PolicyOutlinedIcon from '@mui/icons-material/PolicyOutlined'
import VerifiedUserOutlinedIcon from '@mui/icons-material/VerifiedUserOutlined'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useAuthStore } from '../auth/authStore'
import { AppShell } from '@/app/shell/AppShell'
import { AsyncState, RecordRow, SectionCard, StatusChip } from '@/shared/components/ui'
import { LiveBadge } from '@/shared/components/LiveBadge'
import { coverageTypeLabel, formatDateTimeIN, formatINRFromPaise } from '@/shared/lib/format'
import type { DashboardData } from './dashboardData'
import { selectAttentionItems } from './dashboardAttention'
import { AttentionCard } from './PolicyholderDashboard'

const DISPLAY_FONT = '"Sora", Inter, sans-serif'

const QUICK_ACTIONS = [
  {
    label: 'Underwriting cases',
    caption: 'Review referred applications and record decisions',
    icon: VerifiedUserOutlinedIcon,
    path: '/underwriting',
    tint: { fg: '#2f4ecb', bg: '#eef2ff', ring: '#d3ddfb' },
  },
  {
    label: 'Investigations',
    caption: 'Flagged risks and evidence reviews',
    icon: ManageSearchOutlinedIcon,
    path: '/investigations',
    tint: { fg: '#b54708', bg: '#fffaeb', ring: '#fedf89' },
  },
  {
    label: 'Coverage & renewals',
    caption: 'Member eligibility and renewal pipeline',
    icon: PolicyOutlinedIcon,
    path: '/coverage',
    tint: { fg: '#0f766e', bg: '#f0fdfa', ring: '#99f6e4' },
  },
  {
    label: 'Plan catalogue',
    caption: 'Author and publish plan versions',
    icon: HealthAndSafetyOutlinedIcon,
    path: '/products',
    tint: { fg: '#6941c6', bg: '#f5f3ff', ring: '#ddd6fe' },
  },
] as const

function UnderwritingQueue({ d, onNavigate }: { d: DashboardData; onNavigate: (path: string) => void }) {
  const cases = [...d.openUwCases]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 8)

  return (
    <SectionCard
      title="Underwriting queue"
      subtitle="Referred applications awaiting a decision."
      actions={
        cases.length > 0 ? (
          <Chip
            size="small"
            color="primary"
            variant="outlined"
            label={`${d.openUwCases.length} open`}
            component="button"
            onClick={() => onNavigate('/underwriting')}
            sx={{ cursor: 'pointer' }}
          />
        ) : undefined
      }
    >
      <AsyncState
        isPending={d.uwPending}
        isEmpty={cases.length === 0}
        emptyTitle="Queue is clear"
        emptyDescription="New underwriting cases referred from quotes will appear here."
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
            {cases.map((uwCase) => (
              <RecordRow
                key={uwCase.id}
                title={uwCase.productName ?? d.productLabel(uwCase.productId)}
                chips={
                  <>
                    <StatusChip status={uwCase.status} />
                    <Chip size="small" variant="outlined" label={coverageTypeLabel(uwCase.coverageType)} />
                  </>
                }
                subtitle={`${uwCase.memberName ?? d.memberLabel(uwCase.memberId)}${uwCase.agentName ? ` · via ${uwCase.agentName}` : ''} · plan v${uwCase.planVersion} · ${uwCase.members.length} member${uwCase.members.length === 1 ? '' : 's'} · received ${formatDateTimeIN(uwCase.createdAt)}`}
                actions={
                  <Typography
                    sx={{
                      fontFamily: DISPLAY_FONT,
                      fontWeight: 700,
                      fontSize: '0.95rem',
                      color: '#101828',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {formatINRFromPaise(uwCase.totalPremiumPaise)}
                  </Typography>
                }
                onClick={() => onNavigate('/underwriting')}
              />
            ))}
          </Stack>
        </Box>
      </AsyncState>
    </SectionCard>
  )
}

function CatalogueHealth({ d, onNavigate }: { d: DashboardData; onNavigate: (path: string) => void }) {
  const products = d.productsData ?? []
  const counts = {
    ACTIVE: products.filter((p) => p.status === 'ACTIVE').length,
    DRAFT: products.filter((p) => p.status === 'DRAFT').length,
    RETIRED: products.filter((p) => p.status === 'RETIRED').length,
  }
  const rows = [
    { label: 'Active plans', value: counts.ACTIVE, tint: '#067647' },
    { label: 'Draft plans', value: counts.DRAFT, tint: '#b54708' },
    { label: 'Retired plans', value: counts.RETIRED, tint: '#475467' },
  ]

  return (
    <SectionCard
      title="Catalogue health"
      subtitle="Product catalogue across all statuses."
      actions={
        <Button size="small" onClick={() => onNavigate('/products')}>
          Open catalogue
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
          {d.draftProducts.length > 0
            ? `${d.draftProducts.length} draft plan${d.draftProducts.length === 1 ? '' : 's'} awaiting version authoring or publication.`
            : 'No draft plans pending publication.'}
        </Typography>
      </Stack>
    </SectionCard>
  )
}

/**
 * Underwriter dashboard — a risk-and-catalogue workspace led by the
 * underwriting queue, investigation oversight, and plan-catalogue health.
 * Distinct from the insurer-wide operations composition.
 */
export function UnderwriterDashboard({ d }: { d: DashboardData }) {
  const navigate = useNavigate()
  const principal = useAuthStore((state) => state.principal)

  const [daypart] = useState(() => {
    const hour = new Date().getHours()
    return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  })
  const firstName = principal?.displayName?.split(' ')[0] ?? 'there'

  // Underwriters can't adjudicate claims or settle commissions — keep the
  // attention queue to underwriting cases, investigations, renewals, and
  // catalogue drafts they can actually act on.
  const attentionItems = selectAttentionItems(d, principal).filter((item) =>
    ['uw-', 'inv-', 'renewal-', 'draft-'].some((prefix) => item.id.startsWith(prefix)),
  )

  const heroStats = [
    { label: 'Open cases', value: String(d.openUwCases.length) },
    {
      label: 'Awaiting decision',
      value: String(d.openUwCases.filter((c) => c.status === 'PENDING').length),
    },
    { label: 'Investigations', value: String(d.openInvestigations.length) },
    { label: 'Draft plans', value: String(d.draftProducts.length) },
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
              Underwriting decisions, investigations, and the plan catalogue — all in one place.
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
              background: 'radial-gradient(circle, rgba(47,78,203,0.3), transparent 65%)',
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
                  Underwriting desk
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
                Risk review & plan authoring
              </Typography>

              <Typography sx={{ color: 'rgba(255,255,255,0.62)', fontSize: '0.85rem', mt: 0.9 }}>
                Decide referred applications, oversee investigations, and keep the health-plan
                catalogue published and compliant.
              </Typography>

              <Stack direction="row" spacing={1.25} sx={{ mt: 2.5, flexWrap: 'wrap', rowGap: 1 }}>
                <Button
                  variant="contained"
                  onClick={() => navigate('/underwriting')}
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
                  Review cases
                </Button>
                <Button
                  variant="outlined"
                  onClick={() => navigate('/products')}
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
                  Plan catalogue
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

        {/* Underwriting queue + right rail */}
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, lg: 8 }}>
            <UnderwritingQueue d={d} onNavigate={navigate} />
          </Grid>
          <Grid size={{ xs: 12, lg: 4 }}>
            <Stack spacing={2}>
              <AttentionCard
                items={attentionItems}
                onNavigate={navigate}
                subtitle="Cases, investigations, renewals, and drafts that need a decision."
                emptyTitle="All clear"
                emptyDescription="Underwriting cases, investigations, and renewal notices will appear here."
                fixedHeight={320}
              />
              <CatalogueHealth d={d} onNavigate={navigate} />
            </Stack>
          </Grid>
        </Grid>
      </Stack>
    </AppShell>
  )
}
