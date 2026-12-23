import {
  Alert,
  Avatar,
  Box,
  Card,
  Chip,
  Grid,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import { Suspense } from 'react'
import { useNavigate } from 'react-router'
import type { MemberProfile } from '@ehim/contracts'
import { AppShell } from '@/app/shell/AppShell'
import { fetchMemberProfile } from './api'
import { DocumentsPanel } from '../claims/DocumentsPanel'
import { RecordRow, SectionCard, StatusChip } from '@/shared/components/ui'
import { lazyNamed } from '@/shared/lib/lazyNamed'
import { formatDateIN } from '@/shared/lib/format'
import { useAuthStore } from '../auth/authStore'

const DISPLAY_FONT = '"Sora", Inter, sans-serif'

// Profile form and dependents management carry their own zod schemas, RHF
// forms, and mutations — load them only for activated accounts that render them.
const MemberProfileForm = lazyNamed<{
  profile: Awaited<ReturnType<typeof fetchMemberProfile>>
  disabled?: boolean
}>(() => import('./MemberProfileForm'), 'MemberProfileForm')
const DependentsPanel = lazyNamed(() => import('./DependentsPanel'), 'DependentsPanel')

function memberInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return (parts[0]?.[0] ?? 'M') + (parts[1]?.[0] ?? '')
}

function IdentityBanner({
  profile,
  statusLabel,
}: {
  profile: MemberProfile
  statusLabel: string
}) {
  const contactLine = [profile.email, profile.phone].filter(Boolean).join('  ·  ')
  return (
    <Card
      variant="outlined"
      sx={{
        position: 'relative',
        overflow: 'hidden',
        borderRadius: '18px',
        borderColor: '#e4e7ec',
      }}
    >
      <Box
        sx={{
          position: 'absolute',
          inset: 0,
          background:
            'linear-gradient(115deg, rgba(47,78,203,0.07) 0%, rgba(15,118,110,0.06) 55%, transparent 100%)',
          pointerEvents: 'none',
        }}
      />
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={2.5}
        sx={{
          position: 'relative',
          p: { xs: 2.5, md: 3 },
          alignItems: { sm: 'center' },
          justifyContent: 'space-between',
        }}
      >
        <Stack direction="row" spacing={2.5} sx={{ alignItems: 'center', minWidth: 0 }}>
          <Avatar
            sx={{
              width: { xs: 56, md: 64 },
              height: { xs: 56, md: 64 },
              fontSize: { xs: '1.25rem', md: '1.45rem' },
              fontWeight: 800,
              fontFamily: DISPLAY_FONT,
              color: '#ffffff',
              background: 'linear-gradient(135deg, #2f4ecb 0%, #0f766e 100%)',
              boxShadow: '0 12px 24px -12px rgba(47,78,203,0.55)',
              flexShrink: 0,
            }}
          >
            {memberInitials(profile.fullName)}
          </Avatar>
          <Box sx={{ minWidth: 0 }}>
            <Typography
              variant="h5"
              component="h1"
              sx={{
                fontFamily: DISPLAY_FONT,
                fontWeight: 800,
                color: '#101828',
                fontSize: { xs: '1.35rem', md: '1.6rem' },
                letterSpacing: '-0.03em',
                lineHeight: 1.15,
              }}
            >
              {profile.fullName}
            </Typography>
            {contactLine && (
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ mt: 0.5, fontSize: '0.85rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
              >
                {contactLine}
              </Typography>
            )}
            <Stack direction="row" spacing={1} sx={{ mt: 1, flexWrap: 'wrap', rowGap: 0.75 }}>
              <StatusChip status={statusLabel} />
              <Chip
                size="small"
                variant="outlined"
                label={`Member since ${formatDateIN(profile.createdAt.slice(0, 10))}`}
                sx={{ fontWeight: 600 }}
              />
              <Chip
                size="small"
                variant="outlined"
                label={`ID ${profile.id}`}
                sx={{ fontFamily: 'ui-monospace, monospace', fontWeight: 600 }}
              />
            </Stack>
          </Box>
        </Stack>
      </Stack>
    </Card>
  )
}

export function MemberProfilePage() {
  const navigate = useNavigate()
  const accountStatus = useAuthStore((state) => state.principal?.accountStatus)
  const accountRestricted =
    accountStatus === 'INVITED' || accountStatus === 'PENDING' || accountStatus === 'REJECTED'
  const profileQuery = useQuery({ queryKey: ['members', 'me'], queryFn: fetchMemberProfile })

  const profile = profileQuery.data
  const statusLabel =
    accountRestricted && accountStatus ? accountStatus : (profile?.status ?? '')

  return (
    <AppShell>
      <Box sx={{ pt: { xs: 2, md: 3 } }}>
      {accountStatus === 'REJECTED' && (
        <Alert severity="error" sx={{ mb: 3 }}>
          Your account was not approved during review. This profile is read-only — please
          contact support if you believe this is a mistake, or sign out using the button
          above.
        </Alert>
      )}
      {accountStatus === 'PENDING' && (
        <Alert severity="info" sx={{ mb: 3 }}>
          Your account is pending admin approval. Profile details are read-only until your
          account is activated.
        </Alert>
      )}
      {accountStatus === 'INVITED' && (
        <Alert severity="info" sx={{ mb: 3 }}>
          Your account invitation is still pending. Profile details are read-only until
          your account is activated.
        </Alert>
      )}

      {profileQuery.isPending && (
        <Stack spacing={2}>
          <Skeleton variant="rounded" height={120} sx={{ borderRadius: '18px' }} />
          <Skeleton variant="rounded" height={380} sx={{ borderRadius: '16px' }} />
        </Stack>
      )}
      {profileQuery.isError && <Alert severity="error">{profileQuery.error.message}</Alert>}

      {profile && (
        <>
          <Box sx={{ mb: 3 }}>
            <IdentityBanner profile={profile} statusLabel={statusLabel} />
          </Box>

          <Grid container spacing={3}>
            <Grid size={{ xs: 12, lg: 8 }}>
              <SectionCard
                title="Personal details"
                subtitle="Name, date of birth, and contact information used across quotes and claims."
              >
                <Suspense fallback={null}>
                  <MemberProfileForm
                    key={`${profile.id}:${profile.updatedAt}`}
                    profile={profile}
                    disabled={accountRestricted}
                  />
                </Suspense>
              </SectionCard>
            </Grid>

            <Grid size={{ xs: 12, lg: 4 }}>
              <Stack spacing={3}>
                <SectionCard
                  title="Identity documents"
                  subtitle="KYC proofs linked to your member profile."
                >
                  <DocumentsPanel
                    subjectType="MEMBER_PROFILE"
                    subjectId={profile.id}
                    uploadLabel="Upload identity document"
                    uploadDisabled={accountRestricted}
                  />
                </SectionCard>

                <SectionCard title="Account" subtitle="Profile and security shortcuts.">
                  <Stack spacing={1.25}>
                    <RecordRow
                      title="My coverages"
                      subtitle="Active policies and renewal history"
                      onClick={() => navigate('/coverage')}
                    />
                    <RecordRow
                      title="Security & sessions"
                      subtitle="Password, MFA, and signed-in devices"
                      onClick={() => navigate('/account/security')}
                    />
                  </Stack>
                </SectionCard>
              </Stack>
            </Grid>
          </Grid>
        </>
      )}

      {!accountRestricted && (
        <Box sx={{ mt: 3 }}>
          <Suspense fallback={null}>
            <DependentsPanel />
          </Suspense>
        </Box>
      )}
      </Box>
    </AppShell>
  )
}
