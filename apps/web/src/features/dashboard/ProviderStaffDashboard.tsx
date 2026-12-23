import { Box, Button, Chip, Grid, Skeleton, Stack, Typography } from '@mui/material'
import AssignmentOutlinedIcon from '@mui/icons-material/AssignmentOutlined'
import AutorenewOutlinedIcon from '@mui/icons-material/AutorenewOutlined'
import ChevronRightOutlinedIcon from '@mui/icons-material/ChevronRightOutlined'
import LocalHospitalOutlinedIcon from '@mui/icons-material/LocalHospitalOutlined'
import MedicalServicesOutlinedIcon from '@mui/icons-material/MedicalServicesOutlined'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import type { Provider } from '@ehim/contracts'
import { useAuthStore } from '../auth/authStore'
import { AppShell } from '@/app/shell/AppShell'
import { fetchMyProviderOrganization } from '../providers/api'
import { AsyncState, RecordRow, SectionCard, StatusChip } from '@/shared/components/ui'
import { LiveBadge } from '@/shared/components/LiveBadge'
import { formatDateIN, formatDateTimeIN, formatINRFromPaise } from '@/shared/lib/format'
import type { DashboardData } from './dashboardData'
import { selectAttentionItems } from './dashboardAttention'
import { AttentionCard } from './PolicyholderDashboard'

const DISPLAY_FONT = '"Sora", Inter, sans-serif'

const PROVIDER_TYPE_LABELS: Record<Provider['type'], string> = {
  HOSPITAL: 'Hospital',
  CLINIC: 'Clinic',
  DIAGNOSTIC_CENTER: 'Diagnostic center',
  PHARMACY: 'Pharmacy',
  OTHER: 'Healthcare provider',
}

const ORG_STATUS_META: Record<Provider['status'], { label: string; fg: string; bg: string; border: string }> = {
  ACTIVE: { label: 'Active', fg: '#d1fae5', bg: 'rgba(52,211,153,0.14)', border: 'rgba(52,211,153,0.3)' },
  PENDING: { label: 'Pending approval', fg: '#fde68a', bg: 'rgba(252,211,77,0.14)', border: 'rgba(252,211,77,0.3)' },
  SUSPENDED: { label: 'Suspended', fg: '#fecdd3', bg: 'rgba(251,113,133,0.14)', border: 'rgba(251,113,133,0.3)' },
}

const QUICK_ACTIONS = [
  {
    label: 'Submit a claim',
    caption: 'File a reimbursement claim for a patient',
    icon: MedicalServicesOutlinedIcon,
    path: '/claims',
    tint: { fg: '#0f766e', bg: '#f0fdfa', ring: '#99f6e4' },
  },
  {
    label: 'Request authorization',
    caption: 'Pre-approval for planned procedures',
    icon: AssignmentOutlinedIcon,
    path: '/claims',
    tint: { fg: '#6941c6', bg: '#f5f3ff', ring: '#ddd6fe' },
  },
  {
    label: 'Coverage & renewals',
    caption: 'Policies linked to your organization',
    icon: AutorenewOutlinedIcon,
    path: '/coverage',
    tint: { fg: '#b54708', bg: '#fffaeb', ring: '#fedf89' },
  },
  {
    label: 'Provider network',
    caption: 'Your organization and directory status',
    icon: LocalHospitalOutlinedIcon,
    path: '/providers',
    tint: { fg: '#2f4ecb', bg: '#eef2ff', ring: '#d3ddfb' },
  },
] as const

function IntakeFeed({ d, onNavigate }: { d: DashboardData; onNavigate: (path: string) => void }) {
  const items = [
    ...d.claims.map((claim) => ({
      id: `claim-${claim.id}`,
      kind: 'Claim' as const,
      reference: claim.reference,
      status: claim.status,
      createdAt: claim.createdAt,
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
      memberId: pa.memberId,
      productId: pa.productId,
      amount: pa.requestedAmountPaise !== null ? formatINRFromPaise(pa.requestedAmountPaise) : null,
      detail: `${pa.procedureCode} · service ${formatDateIN(pa.serviceDate)}`,
    })),
  ]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 8)

  return (
    <SectionCard
      title="Claims & authorizations"
      subtitle="Latest intake submissions for your organization."
      actions={
        items.length > 0 ? (
          <Chip
            size="small"
            color="primary"
            variant="outlined"
            label={`${items.length} recent`}
            component="button"
            onClick={() => onNavigate('/claims')}
            sx={{ cursor: 'pointer' }}
          />
        ) : undefined
      }
    >
      <AsyncState
        isPending={d.claimsPending || d.paPending}
        isEmpty={items.length === 0}
        emptyTitle="No intake yet"
        emptyDescription="Claims and prior-authorization requests submitted by your organization will appear here."
      >
        <Box
          sx={{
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
          }}
        >
          <Stack spacing={1.25}>
            {items.map((item) => (
              <RecordRow
                key={item.id}
                title={item.reference}
                chips={
                  <>
                    <StatusChip status={item.status} />
                    <Chip size="small" variant="outlined" label={item.kind} />
                  </>
                }
                subtitle={`${d.memberText(item.memberId)}${item.productId ? ` · ${d.productLabel(item.productId)}` : ''} · ${item.detail} · received ${formatDateTimeIN(item.createdAt)}${item.amount ? ` · ${item.amount}` : ''}`}
                onClick={() => onNavigate('/claims')}
              />
            ))}
          </Stack>
        </Box>
      </AsyncState>
    </SectionCard>
  )
}

/**
 * Provider staff dashboard — a care-organization workspace led by the
 * provider organization's status hero, intake quick actions, and the
 * claims/authorization feed. Distinct from both the member and insurer
 * operations compositions.
 */
export function ProviderStaffDashboard({ d }: { d: DashboardData }) {
  const navigate = useNavigate()
  const principal = useAuthStore((state) => state.principal)

  const [daypart] = useState(() => {
    const hour = new Date().getHours()
    return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  })
  const firstName = principal?.displayName?.split(' ')[0] ?? 'there'

  const orgQuery = useQuery({
    queryKey: ['providers', 'me'],
    queryFn: fetchMyProviderOrganization,
    refetchInterval: 20_000,
  })
  const org = orgQuery.data ?? null
  const orgStatus = org ? ORG_STATUS_META[org.status] : null

  // Provider staff can't act on catalogue drafts or quoted premiums — drop
  // those attention items even though the nav allows browsing those pages.
  const attentionItems = selectAttentionItems(d, principal).filter(
    (item) => item.status !== 'DRAFT' && item.status !== 'QUOTED' && item.status !== 'ACCRUED',
  )

  const pipelineCount = d.openClaims.length + d.openPriorAuths.length
  const heroStats = org
    ? [
        { label: 'Claims in pipeline', value: String(pipelineCount) },
        { label: 'Flagged for review', value: String(d.flaggedClaims.length) },
        { label: 'Total claims', value: String(d.claims.length) },
      ]
    : []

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
              Your organization's claims, authorizations, and network status — all in one place.
            </Typography>
          </Box>
          <LiveBadge />
        </Stack>

        {/* Organization hero */}
        {orgQuery.isPending ? (
          <Skeleton variant="rounded" height={200} sx={{ borderRadius: '20px' }} />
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

            {org && orgStatus ? (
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
                        bgcolor: org.status === 'ACTIVE' ? '#34d399' : org.status === 'PENDING' ? '#fcd34d' : '#fda4af',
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
                      {PROVIDER_TYPE_LABELS[org.type]} · {orgStatus.label}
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
                    {org.name}
                  </Typography>

                  <Typography sx={{ color: 'rgba(255,255,255,0.62)', fontSize: '0.85rem', mt: 0.9 }}>
                    {org.address
                      ? `${org.address.line1} · ${org.address.city}, ${org.address.state}`
                      : 'Network provider organization'}
                    {org.contactEmail ? ` · ${org.contactEmail}` : ''}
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
                      Submit a claim
                    </Button>
                    <Button
                      variant="outlined"
                      onClick={() => navigate('/providers')}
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
                      View organization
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
            ) : (
              /* No organization registered yet — onboarding hero */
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
                    <LocalHospitalOutlinedIcon />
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
                      Set up your provider organization
                    </Typography>
                    <Typography sx={{ color: 'rgba(255,255,255,0.62)', fontSize: '0.85rem', mt: 0.5 }}>
                      Register your hospital, clinic, or diagnostic center to start submitting
                      claims and prior-authorization requests.
                    </Typography>
                  </Box>
                </Stack>
                <Button
                  variant="contained"
                  onClick={() => navigate('/providers')}
                  sx={{
                    bgcolor: '#ffffff',
                    backgroundImage: 'none',
                    color: '#101a3d',
                    fontWeight: 700,
                    borderRadius: '10px',
                    flexShrink: 0,
                    '&:hover': { bgcolor: '#eef2ff', backgroundImage: 'none' },
                  }}
                >
                  Register organization
                </Button>
              </Stack>
            )}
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

        {/* Intake feed + attention queue */}
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, lg: 8 }}>
            <IntakeFeed d={d} onNavigate={navigate} />
          </Grid>
          <Grid size={{ xs: 12, lg: 4 }}>
            <AttentionCard
              items={attentionItems}
              onNavigate={navigate}
              subtitle="Claims, authorizations, and renewals that need your organization."
              emptyTitle="All clear"
              emptyDescription="New claims, authorizations, and renewal notices will appear here."
            />
          </Grid>
        </Grid>
      </Stack>
    </AppShell>
  )
}
