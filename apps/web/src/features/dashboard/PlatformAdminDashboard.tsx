import { Box, Button, Chip, Grid, Stack, Typography } from '@mui/material'
import AdminPanelSettingsOutlinedIcon from '@mui/icons-material/AdminPanelSettingsOutlined'
import ChevronRightOutlinedIcon from '@mui/icons-material/ChevronRightOutlined'
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined'
import HistoryOutlinedIcon from '@mui/icons-material/HistoryOutlined'
import MonetizationOnOutlinedIcon from '@mui/icons-material/MonetizationOnOutlined'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useAuthStore } from '../auth/authStore'
import { AppShell } from '@/app/shell/AppShell'
import { fetchAdminUsers } from '../admin/api'
import { AsyncState, RecordRow, SectionCard, StatusChip } from '@/shared/components/ui'
import { LiveBadge } from '@/shared/components/LiveBadge'
import type { AdminUser } from '@ehim/contracts'
import type { DashboardData } from './dashboardData'
import { LIVE_REFETCH_MS } from './dashboardData'
import { selectAttentionItems } from './dashboardAttention'
import { AttentionCard } from './PolicyholderDashboard'

const DISPLAY_FONT = '"Sora", Inter, sans-serif'

const QUICK_ACTIONS = [
  {
    label: 'User administration',
    caption: 'Approve accounts and provision staff roles',
    icon: AdminPanelSettingsOutlinedIcon,
    path: '/admin/users',
    tint: { fg: '#2f4ecb', bg: '#eef2ff', ring: '#d3ddfb' },
  },
  {
    label: 'Audit log',
    caption: 'Governance events across the platform',
    icon: HistoryOutlinedIcon,
    path: '/admin/audit',
    tint: { fg: '#6941c6', bg: '#f5f3ff', ring: '#ddd6fe' },
  },
  {
    label: 'Finance & commissions',
    caption: 'Commission accruals and payouts',
    icon: MonetizationOnOutlinedIcon,
    path: '/finance',
    tint: { fg: '#067647', bg: '#ecfdf3', ring: '#a6f4c5' },
  },
  {
    label: 'Agent directory',
    caption: 'Distribution partners and licenses',
    icon: GroupsOutlinedIcon,
    path: '/agents',
    tint: { fg: '#b54708', bg: '#fffaeb', ring: '#fedf89' },
  },
] as const

function ApprovalQueue({
  pendingUsers,
  pendingAgents,
  pendingProviders,
  isPending,
  onNavigate,
}: {
  pendingUsers: AdminUser[]
  pendingAgents: number
  pendingProviders: number
  isPending: boolean
  onNavigate: (path: string) => void
}) {
  const asideCount = pendingAgents + pendingProviders

  return (
    <SectionCard
      title="Approval queue"
      subtitle="Self-registered accounts awaiting administrator review."
      actions={
        pendingUsers.length > 0 ? (
          <Chip
            size="small"
            color="warning"
            label={`${pendingUsers.length} pending`}
            sx={{ fontWeight: 700 }}
          />
        ) : undefined
      }
    >
      <AsyncState
        isPending={isPending}
        isEmpty={pendingUsers.length === 0}
        emptyTitle="No pending approvals"
        emptyDescription="New self-registered accounts will appear here for review."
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
            {pendingUsers.map((user) => (
              <RecordRow
                key={user.id}
                title={user.displayName}
                chips={
                  <>
                    <StatusChip status={user.status} />
                    {user.roles.slice(0, 2).map((role) => (
                      <Chip key={role} size="small" variant="outlined" label={role.replace(/_/g, ' ')} />
                    ))}
                  </>
                }
                subtitle={`${user.email}${user.emailVerified ? '' : ' · email unverified'}${
                  user.mfaEnabled ? ' · MFA on' : ''
                }`}
                actions={
                  <Typography
                    sx={{
                      fontFamily: DISPLAY_FONT,
                      fontWeight: 700,
                      fontSize: '0.85rem',
                      color: '#2f4ecb',
                    }}
                  >
                    Review
                  </Typography>
                }
                onClick={() => onNavigate('/admin/users')}
              />
            ))}
          </Stack>
        </Box>
      </AsyncState>
      {asideCount > 0 ? (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>
          {pendingAgents > 0
            ? `${pendingAgents} agent${pendingAgents === 1 ? '' : 's'} awaiting approval · `
            : ''}
          {pendingProviders > 0
            ? `${pendingProviders} provider${pendingProviders === 1 ? '' : 's'} awaiting approval`
            : ''}
          {' — manage these from their respective workspaces.'}
        </Typography>
      ) : null}
    </SectionCard>
  )
}

function GovernanceSnapshot({ users }: { users: AdminUser[] }) {
  const counts = {
    total: users.length,
    active: users.filter((u) => u.status === 'ACTIVE').length,
    invited: users.filter((u) => u.status === 'INVITED').length,
    mfa: users.filter((u) => u.mfaEnabled).length,
  }
  const rows = [
    { label: 'Total accounts', value: counts.total, tint: '#101828' },
    { label: 'Active', value: counts.active, tint: '#067647' },
    { label: 'Invited', value: counts.invited, tint: '#2f4ecb' },
    { label: 'MFA enabled', value: counts.mfa, tint: '#6941c6' },
  ]

  return (
    <SectionCard title="Governance snapshot" subtitle="Identity and access across the platform.">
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
          {counts.total > 0
            ? `${Math.round((counts.mfa / counts.total) * 100)}% of accounts have multi-factor authentication enabled.`
            : 'Account security metrics will appear once users are provisioned.'}
        </Typography>
      </Stack>
    </SectionCard>
  )
}

/**
 * Platform-admin dashboard — governance and oversight: account approvals,
 * cross-domain work queues, and platform health. Every operational queue an
 * admin can act on surfaces here.
 */
export function PlatformAdminDashboard({ d }: { d: DashboardData }) {
  const navigate = useNavigate()
  const principal = useAuthStore((state) => state.principal)

  const [daypart] = useState(() => {
    const hour = new Date().getHours()
    return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  })
  const firstName = principal?.displayName?.split(' ')[0] ?? 'there'

  const usersQuery = useQuery({
    queryKey: ['admin', 'users'],
    queryFn: fetchAdminUsers,
    refetchInterval: LIVE_REFETCH_MS,
  })
  const adminUsers = usersQuery.data ?? []
  const pendingUsers = adminUsers.filter((user) => user.status === 'PENDING')

  const attentionItems = selectAttentionItems(d, principal)

  const heroStats = [
    { label: 'Pending approvals', value: String(pendingUsers.length) },
    { label: 'Pending agents', value: String(d.pendingAgents.length) },
    { label: 'Pending providers', value: String(d.pendingProviders.length) },
    { label: 'Open investigations', value: String(d.openInvestigations.length) },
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
              Platform governance, account approvals, and cross-domain operations.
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
            background: 'linear-gradient(115deg, #0a1430 0%, #1b2f66 52%, #3b1d5e 100%)',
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
              background: 'radial-gradient(circle, rgba(105,65,198,0.25), transparent 65%)',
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
                  Platform control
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
                Administration & oversight
              </Typography>

              <Typography sx={{ color: 'rgba(255,255,255,0.62)', fontSize: '0.85rem', mt: 0.9 }}>
                Approve new accounts, oversee every operational queue, and keep the platform
                audited and healthy.
              </Typography>

              <Stack direction="row" spacing={1.25} sx={{ mt: 2.5, flexWrap: 'wrap', rowGap: 1 }}>
                <Button
                  variant="contained"
                  onClick={() => navigate('/admin/users')}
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
                  Review users
                </Button>
                <Button
                  variant="outlined"
                  onClick={() => navigate('/admin/audit')}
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
                  Audit log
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

        {/* Approval queue + right rail */}
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, lg: 8 }}>
            <ApprovalQueue
              pendingUsers={pendingUsers}
              pendingAgents={d.pendingAgents.length}
              pendingProviders={d.pendingProviders.length}
              isPending={usersQuery.isPending}
              onNavigate={navigate}
            />
          </Grid>
          <Grid size={{ xs: 12, lg: 4 }}>
            <Stack spacing={2}>
              <AttentionCard
                items={attentionItems}
                onNavigate={navigate}
                subtitle="Work queues across every module — claims, underwriting, renewals, and catalogue."
                emptyTitle="All clear"
                emptyDescription="Operational items needing attention will appear here."
                fixedHeight={320}
              />
              <GovernanceSnapshot users={adminUsers} />
            </Stack>
          </Grid>
        </Grid>
      </Stack>
    </AppShell>
  )
}
