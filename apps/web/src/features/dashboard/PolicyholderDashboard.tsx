import { Box, Button, Chip, Grid, Skeleton, Stack, Typography } from '@mui/material'
import CalculateOutlinedIcon from '@mui/icons-material/CalculateOutlined'
import CategoryOutlinedIcon from '@mui/icons-material/CategoryOutlined'
import ChevronRightOutlinedIcon from '@mui/icons-material/ChevronRightOutlined'
import GroupOutlinedIcon from '@mui/icons-material/GroupOutlined'
import HealthAndSafetyOutlinedIcon from '@mui/icons-material/HealthAndSafetyOutlined'
import MedicalServicesOutlinedIcon from '@mui/icons-material/MedicalServicesOutlined'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useAuthStore } from '../auth/authStore'
import { AppShell } from '@/app/shell/AppShell'
import { AsyncState, EmptyState, RecordRow, SectionCard, StatusChip } from '@/shared/components/ui'
import { LiveBadge } from '@/shared/components/LiveBadge'
import { formatDateIN, formatINRFromPaise } from '@/shared/lib/format'
import type { AttentionItem, DashboardData } from './dashboardData'
import { selectAttentionItems } from './dashboardAttention'

const DISPLAY_FONT = '"Sora", Inter, sans-serif'

const QUICK_ACTIONS = [
  {
    label: 'Get a premium quote',
    caption: 'Compare plans and check eligibility',
    icon: CalculateOutlinedIcon,
    path: '/quotes',
    tint: { fg: '#2f4ecb', bg: '#eef2ff', ring: '#d3ddfb' },
  },
  {
    label: 'File a claim',
    caption: 'Reimbursement or prior authorization',
    icon: MedicalServicesOutlinedIcon,
    path: '/claims',
    tint: { fg: '#0f766e', bg: '#f0fdfa', ring: '#99f6e4' },
  },
  {
    label: 'Browse health plans',
    caption: 'Explore the published catalogue',
    icon: CategoryOutlinedIcon,
    path: '/products',
    tint: { fg: '#6941c6', bg: '#f5f3ff', ring: '#ddd6fe' },
  },
  {
    label: 'Profile & dependents',
    caption: 'Manage covered family members',
    icon: GroupOutlinedIcon,
    path: '/profile',
    tint: { fg: '#b54708', bg: '#fffaeb', ring: '#fedf89' },
  },
] as const

function daysUntil(dateISO: string): number {
  const ms = new Date(`${dateISO}T00:00:00`).getTime() - Date.now()
  return Math.max(0, Math.ceil(ms / 86_400_000))
}

function coverageTypeLabel(type: string): string {
  return type === 'FAMILY_FLOATER' ? 'Family floater' : 'Individual'
}

/** Circular countdown ring rendered on the dark hero card. */
function RenewalRing({ daysLeft }: { daysLeft: number }) {
  const radius = 50
  const circumference = 2 * Math.PI * radius
  const progress = Math.max(0.02, Math.min(1, daysLeft / 365))
  const color = daysLeft <= 7 ? '#fda4af' : daysLeft <= 30 ? '#fcd34d' : '#5eead4'

  return (
    <Box sx={{ position: 'relative', width: 132, height: 132, flexShrink: 0 }}>
      <Box
        component="svg"
        width={132}
        height={132}
        viewBox="0 0 132 132"
        sx={{ display: 'block', transform: 'rotate(-90deg)' }}
      >
        <circle cx={66} cy={66} r={radius} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth={9} />
        <circle
          cx={66}
          cy={66}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={9}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - progress)}
        />
      </Box>
      <Box
        sx={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Typography
          sx={{
            fontFamily: DISPLAY_FONT,
            color: '#ffffff',
            fontWeight: 800,
            fontSize: '1.9rem',
            lineHeight: 1,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {daysLeft}
        </Typography>
        <Typography
          sx={{
            color: 'rgba(255,255,255,0.55)',
            fontSize: '0.66rem',
            fontWeight: 800,
            letterSpacing: '0.12em',
            textTransform: 'uppercase',
            mt: '3px',
          }}
        >
          days left
        </Typography>
      </Box>
    </Box>
  )
}

export function AttentionCard({
  items,
  onNavigate,
  subtitle = 'Renewals, payments, and claim updates that need you.',
  emptyTitle = "You're all set",
  emptyDescription = 'Nothing needs your attention right now — new notices and updates will appear here.',
  fixedHeight,
}: {
  items: AttentionItem[]
  onNavigate: (path: string) => void
  subtitle?: string
  emptyTitle?: string
  emptyDescription?: string
  fixedHeight?: number
}) {
  return (
    <SectionCard
      title="Needs attention"
      subtitle={subtitle}
      actions={
        items.length > 0 ? (
          <Chip
            size="small"
            color="warning"
            label={`${items.length} open`}
            sx={{ fontWeight: 700 }}
          />
        ) : undefined
      }
    >
      {items.length === 0 ? (
        <EmptyState title={emptyTitle} description={emptyDescription} />
      ) : (
        <Box
          sx={{
            ...(fixedHeight ? { height: fixedHeight } : { maxHeight: 400 }),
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
            {items.slice(0, 5).map((item) => (
              <RecordRow
                key={item.id}
                title={item.title}
                chips={<StatusChip status={item.status} />}
                subtitle={item.detail}
                onClick={() => onNavigate(item.path)}
              />
            ))}
          </Stack>
        </Box>
      )}
    </SectionCard>
  )
}

/**
 * Member self-service dashboard — a consumer-grade layout led by a coverage
 * spotlight hero, quick actions, then cover/claims directories. Staff roles
 * get the operations dashboard instead.
 */
export function PolicyholderDashboard({ d }: { d: DashboardData }) {
  const navigate = useNavigate()
  const principal = useAuthStore((state) => state.principal)

  const [daypart] = useState(() => {
    const hour = new Date().getHours()
    return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  })
  const firstName = principal?.displayName?.split(' ')[0] ?? 'there'

  const attentionItems = selectAttentionItems(d, principal)

  // Spotlight the active coverage nearest to expiry — the one that matters most.
  const featured =
    [...d.activeCoverages].sort((a, b) => a.coverageEnd.localeCompare(b.coverageEnd))[0] ?? null
  const otherCoverages = d.coverages.filter((c) => c.id !== featured?.id)
  const listedCoverages = featured ? otherCoverages : d.coverages
  const showCoveragesCard = !featured || listedCoverages.length > 0
  const daysLeft = featured ? daysUntil(featured.coverageEnd) : null
  const renewalUrgent = daysLeft != null && daysLeft <= 30

  const heroStats = featured
    ? [
        { label: 'Members covered', value: String(featured.members.length) },
        { label: 'Claims in progress', value: String(d.openClaims.length + d.openPriorAuths.length) },
        { label: 'Term premium', value: formatINRFromPaise(featured.premium.totalPremiumPaise) },
      ]
    : []

  return (
    <AppShell>
      <Stack spacing={2.5} sx={{ pt: { xs: 1.5, md: 2.5 } }}>
        {/* Compact greeting — lives in content, not app chrome */}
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
              Your cover, claims, and renewals — everything about your health plan in one place.
            </Typography>
          </Box>
          <LiveBadge />
        </Stack>

        {/* Coverage spotlight hero */}
        {d.coveragesPending ? (
          <Skeleton variant="rounded" height={220} sx={{ borderRadius: '20px' }} />
        ) : (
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
            {/* Ambient glows */}
            <Box
              sx={{
                position: 'absolute',
                top: -90,
                right: -60,
                width: 320,
                height: 320,
                borderRadius: '50%',
                background: 'radial-gradient(circle, rgba(15,118,110,0.25), transparent 65%)',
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

            {featured && daysLeft != null ? (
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
                        bgcolor: '#34d399',
                        boxShadow: '0 0 0 4px rgba(52,211,153,0.18)',
                        flexShrink: 0,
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
                      Active coverage
                    </Typography>
                  </Stack>

                  <Typography
                    sx={{
                      fontFamily: DISPLAY_FONT,
                      color: '#ffffff',
                      fontWeight: 800,
                      fontSize: { xs: '1.45rem', md: '1.8rem' },
                      letterSpacing: '-0.03em',
                      lineHeight: 1.15,
                    }}
                  >
                    {featured.productName ?? d.productLabel(featured.productId)}
                  </Typography>

                  <Typography sx={{ color: 'rgba(255,255,255,0.62)', fontSize: '0.85rem', mt: 0.9 }}>
                    {coverageTypeLabel(featured.coverageType)} · Plan v{featured.planVersion} ·{' '}
                    {featured.members.length} member{featured.members.length === 1 ? '' : 's'} covered ·{' '}
                    {formatINRFromPaise(featured.premium.totalPremiumPaise)} term premium
                  </Typography>

                  <Typography sx={{ color: 'rgba(255,255,255,0.62)', fontSize: '0.85rem', mt: 0.4 }}>
                    Valid {formatDateIN(featured.coverageStart)} – {formatDateIN(featured.coverageEnd)}
                  </Typography>

                  <Stack direction="row" spacing={1.25} sx={{ mt: 2.5, flexWrap: 'wrap', rowGap: 1 }}>
                    <Button
                      variant="contained"
                      onClick={() => navigate('/coverage')}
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
                      View coverage
                    </Button>
                    <Button
                      variant="outlined"
                      onClick={() => navigate('/claims')}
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
                      File a claim
                    </Button>
                  </Stack>
                </Box>

                <Stack spacing={1.5} sx={{ alignItems: 'center', flexShrink: 0 }}>
                  <RenewalRing daysLeft={daysLeft} />
                  <Typography sx={{ color: 'rgba(255,255,255,0.55)', fontSize: '0.72rem', fontWeight: 600 }}>
                    Renews {formatDateIN(featured.coverageEnd)}
                  </Typography>
                  {renewalUrgent && (
                    <Chip
                      size="small"
                      label={daysLeft <= 7 ? 'Renewal imminent' : 'Renewal due soon'}
                      sx={{
                        bgcolor: 'rgba(252,211,77,0.14)',
                        color: '#fde68a',
                        border: '1px solid rgba(252,211,77,0.3)',
                        fontWeight: 700,
                        fontSize: '0.68rem',
                      }}
                    />
                  )}
                </Stack>
              </Stack>
            ) : (
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={2.5}
                sx={{ position: 'relative', alignItems: { sm: 'center' }, justifyContent: 'space-between' }}
              >
                <Stack direction="row" spacing={2} sx={{ alignItems: 'center', minWidth: 0 }}>
                  <Box
                    sx={{
                      width: 52,
                      height: 52,
                      borderRadius: '15px',
                      flexShrink: 0,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      bgcolor: 'rgba(255,255,255,0.1)',
                      border: '1px solid rgba(255,255,255,0.16)',
                      color: '#5eead4',
                    }}
                  >
                    <HealthAndSafetyOutlinedIcon />
                  </Box>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography
                      sx={{
                        fontFamily: DISPLAY_FONT,
                        color: '#ffffff',
                        fontWeight: 800,
                        fontSize: { xs: '1.3rem', md: '1.55rem' },
                        letterSpacing: '-0.02em',
                      }}
                    >
                      Your coverage starts here
                    </Typography>
                    <Typography sx={{ color: 'rgba(255,255,255,0.62)', fontSize: '0.85rem', mt: 0.5 }}>
                      Browse the plan catalogue, check your eligibility, and activate a policy in
                      minutes.
                    </Typography>
                  </Box>
                </Stack>
                <Stack direction="row" spacing={1.25} sx={{ flexShrink: 0, flexWrap: 'wrap' }}>
                  <Button
                    variant="contained"
                    onClick={() => navigate('/products')}
                    sx={{
                      bgcolor: '#ffffff',
                      backgroundImage: 'none',
                      color: '#101a3d',
                      fontWeight: 700,
                      borderRadius: '10px',
                      '&:hover': { bgcolor: '#eef2ff', backgroundImage: 'none' },
                    }}
                  >
                    Browse health plans
                  </Button>
                  <Button
                    variant="outlined"
                    onClick={() => navigate('/quotes')}
                    sx={{
                      color: '#ffffff',
                      bgcolor: 'transparent',
                      borderColor: 'rgba(255,255,255,0.35)',
                      fontWeight: 700,
                      borderRadius: '10px',
                      '&:hover': {
                        color: '#ffffff',
                        bgcolor: 'rgba(255,255,255,0.1)',
                        borderColor: 'rgba(255,255,255,0.6)',
                      },
                    }}
                  >
                    Get a quote
                  </Button>
                </Stack>
              </Stack>
            )}

            {/* Coverage pulse strip */}
            {heroStats.length > 0 && (
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={0}
                sx={{
                  position: 'relative',
                  mt: { xs: 2.5, md: 3 },
                  pt: 2,
                  borderTop: '1px solid rgba(255,255,255,0.1)',
                }}
              >
                {heroStats.map((stat, index) => (
                  <Box
                    key={stat.label}
                    sx={{
                      flex: { xs: 'none', sm: 1 },
                      minWidth: 0,
                      width: { xs: '100%', sm: 'auto' },
                      py: { xs: index === 0 ? 0 : 1.25, sm: 0 },
                      pl: { xs: 0, sm: index === 0 ? 0 : 3 },
                      borderLeft: {
                        xs: 'none',
                        sm: index === 0 ? 'none' : '1px solid rgba(255,255,255,0.1)',
                      },
                      borderTop: {
                        xs: index === 0 ? 'none' : '1px solid rgba(255,255,255,0.1)',
                        sm: 'none',
                      },
                    }}
                  >
                    <Typography
                      sx={{
                        color: '#ffffff',
                        fontFamily: DISPLAY_FONT,
                        fontWeight: 800,
                        fontSize: { xs: '1rem', md: '1.2rem' },
                        fontVariantNumeric: 'tabular-nums',
                        lineHeight: 1.1,
                      }}
                    >
                      {stat.value}
                    </Typography>
                    <Typography
                      sx={{
                        color: 'rgba(255,255,255,0.5)',
                        fontSize: '0.68rem',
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
          </Box>
        )}

        {/* Quick actions */}
        <Grid container spacing={2}>
          {QUICK_ACTIONS.map((action) => {
            const Icon = action.icon
            return (
              <Grid key={action.path} size={{ xs: 12, sm: 6, lg: 3 }}>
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

        <Grid container spacing={2}>
          {/* Coverages directory — hidden when the hero already shows the only policy */}
          {showCoveragesCard && (
            <Grid size={{ xs: 12, lg: 8 }}>
              <SectionCard
                title={featured ? 'Other coverages' : 'My coverages'}
                subtitle={
                  featured
                    ? 'Additional policies linked to your profile.'
                    : 'Active and historical health plans linked to your profile.'
                }
                actions={
                  d.coverages.length > 0 ? (
                    <Chip
                      size="small"
                      color="primary"
                      variant="outlined"
                      label={`${d.activeCoverages.length} active`}
                      component="button"
                      onClick={() => navigate('/coverage')}
                      sx={{ cursor: 'pointer' }}
                    />
                  ) : undefined
                }
              >
                <AsyncState
                  isPending={d.coveragesPending}
                  isEmpty={listedCoverages.length === 0}
                  emptyTitle={featured ? 'No other policies' : 'No coverages yet'}
                  emptyDescription={
                    featured
                      ? 'Your active coverage is featured above.'
                      : 'Browse the plan catalogue and accept a quote to activate your first policy.'
                  }
                >
                  <Stack spacing={1.25}>
                    {listedCoverages.slice(0, 5).map((coverage) => (
                      <RecordRow
                        key={coverage.id}
                        title={coverage.productName ?? d.productLabel(coverage.productId)}
                        chips={
                          <>
                            <StatusChip status={coverage.status} />
                            <Chip
                              size="small"
                              variant="outlined"
                              label={coverageTypeLabel(coverage.coverageType)}
                            />
                          </>
                        }
                        subtitle={`${formatINRFromPaise(
                          coverage.premium.totalPremiumPaise,
                        )} premium · ${coverage.members.length} member${
                          coverage.members.length === 1 ? '' : 's'
                        } · cover ends ${formatDateIN(coverage.coverageEnd)}`}
                        onClick={() => navigate('/coverage')}
                      />
                    ))}
                  </Stack>
                </AsyncState>
              </SectionCard>
            </Grid>
          )}

          {/* Attention queue — full width when there is no coverages list */}
          <Grid size={{ xs: 12, lg: showCoveragesCard ? 4 : 12 }}>
            <AttentionCard items={attentionItems} onNavigate={navigate} />
          </Grid>
        </Grid>
      </Stack>
    </AppShell>
  )
}
