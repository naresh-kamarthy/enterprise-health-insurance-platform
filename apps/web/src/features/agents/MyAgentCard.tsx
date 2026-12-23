import { Alert, Avatar, Box, Chip, Divider, Grid, Stack, Typography } from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import { getMyAgent } from './api'
import { useMemberNameById } from './agentHooks'
import { SectionCard, StatusChip } from '@/shared/components/ui'
import { formatDateIN } from '@/shared/lib/format'

const DISPLAY_FONT = '"Sora", Inter, sans-serif'

const MEMBERS_SCROLL_SX = {
  maxHeight: { xs: 220, md: 200 },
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

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')
}

function Fact({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <Box>
      <Typography
        sx={{
          fontSize: '0.64rem',
          fontWeight: 700,
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          color: '#98a2b3',
        }}
      >
        {label}
      </Typography>
      <Typography
        variant="body2"
        sx={{ fontWeight: 600, color: warn ? '#b42318' : '#344054', mt: 0.3 }}
      >
        {value}
      </Typography>
    </Box>
  )
}

export function MyAgentCard() {
  const profileQuery = useQuery({ queryKey: ['agents', 'me'], queryFn: getMyAgent })
  const memberNameById = useMemberNameById(profileQuery.data?.assignedMemberIds ?? [])

  if (profileQuery.isPending) {
    return (
      <SectionCard title="Agent profile">
        <Typography variant="body2" color="text.secondary">
          Loading agent profile…
        </Typography>
      </SectionCard>
    )
  }
  if (profileQuery.isError) {
    return (
      <Alert severity="warning">
        {(profileQuery.error as Error).message} — no agent profile is linked to your account, or
        agent management is not yet provisioned for you.
      </Alert>
    )
  }

  const agent = profileQuery.data
  const memberNames = agent.assignedMemberIds.map(
    (memberId) => memberNameById.get(memberId) ?? memberId,
  )

  return (
    <SectionCard>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
        <Avatar
          sx={{
            width: 60,
            height: 60,
            fontSize: '1.25rem',
            fontWeight: 800,
            fontFamily: DISPLAY_FONT,
            bgcolor: '#eef2ff',
            color: '#2f4ecb',
          }}
        >
          {initials(agent.fullName)}
        </Avatar>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography
            sx={{
              fontFamily: DISPLAY_FONT,
              fontWeight: 700,
              fontSize: '1.15rem',
              color: '#101828',
              letterSpacing: '-0.01em',
              lineHeight: 1.25,
            }}
          >
            {agent.fullName}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.3 }}>
            {agent.reference}
            {agent.email ? ` · ${agent.email}` : ''}
            {agent.phone ? ` · ${agent.phone}` : ''}
          </Typography>
        </Box>
        <StatusChip status={agent.status} />
      </Stack>

      {agent.licenseExpired ? (
        <Alert severity="error" variant="outlined" sx={{ mt: 2 }}>
          License expired
          {agent.licenseExpiry ? ` on ${formatDateIN(agent.licenseExpiry)}` : ''} — renew the
          license to activate the agent, assign members, or create quotes.
        </Alert>
      ) : null}

      <Divider sx={{ my: 2.5 }} />

      <Grid container spacing={2.5}>
        <Grid size={{ xs: 6, sm: 3 }}>
          <Fact label="License" value={agent.licenseNumber} />
        </Grid>
        <Grid size={{ xs: 6, sm: 3 }}>
          <Fact
            label="License expiry"
            value={agent.licenseExpiry ? formatDateIN(agent.licenseExpiry) : 'Not set'}
            warn={agent.licenseExpired}
          />
        </Grid>
        <Grid size={{ xs: 6, sm: 3 }}>
          <Fact label="Territory" value={agent.territory || 'All territories'} />
        </Grid>
        <Grid size={{ xs: 6, sm: 3 }}>
          <Fact
            label="Agency"
            value={agent.agencyId ? `Agency ${agent.agencyId.slice(0, 8)}…` : 'Independent'}
          />
        </Grid>
      </Grid>

      <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', mt: 2.5, gap: 0.75 }}>
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', alignSelf: 'center' }}
        >
          Products:
        </Typography>
        {agent.productIds.length > 0 ? (
          agent.productIds.map((productId) => (
            <Chip key={productId} size="small" variant="outlined" label={productId} />
          ))
        ) : (
          <Chip size="small" color="primary" variant="outlined" label="Unrestricted" />
        )}
      </Stack>

      <Typography
        variant="subtitle2"
        sx={{ mt: 3, mb: 1, fontWeight: 700, color: '#101828' }}
      >
        Assigned members · {memberNames.length}
      </Typography>
      <Box sx={MEMBERS_SCROLL_SX}>
        {memberNames.length > 0 ? (
          <Stack direction="row" spacing={0.75} sx={{ flexWrap: 'wrap', gap: 0.75 }}>
            {memberNames.map((name) => (
              <Chip
                key={name}
                size="small"
                variant="outlined"
                label={name}
                sx={{ fontWeight: 600 }}
              />
            ))}
          </Stack>
        ) : (
          <Typography variant="body2" color="text.secondary">
            No members assigned yet — your administrator will add clients to your book.
          </Typography>
        )}
      </Box>
    </SectionCard>
  )
}
