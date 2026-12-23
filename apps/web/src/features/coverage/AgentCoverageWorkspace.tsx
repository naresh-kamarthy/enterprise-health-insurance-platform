import {
  Alert,
  Autocomplete,
  Avatar,
  Box,
  Button,
  Chip,
  Grid,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import CheckCircleOutlineOutlinedIcon from '@mui/icons-material/CheckCircleOutlineOutlined'
import ChevronRightOutlinedIcon from '@mui/icons-material/ChevronRightOutlined'
import ErrorOutlineOutlinedIcon from '@mui/icons-material/ErrorOutlineOutlined'
import MedicalServicesOutlinedIcon from '@mui/icons-material/MedicalServicesOutlined'
import RequestQuoteOutlinedIcon from '@mui/icons-material/RequestQuoteOutlined'
import VerifiedUserOutlinedIcon from '@mui/icons-material/VerifiedUserOutlined'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import type { Coverage, MemberDirectoryEntry } from '@ehim/contracts'
import { getMyAgent } from '../agents/api'
import { fetchMemberDirectory } from '../members/api'
import { fetchDueRenewals, fetchMemberEligibility } from './api'
import { coverageProductLabel, useProductLookup } from './coverageShared'
import { VerificationCard } from './ProviderCoverageWorkspace'
import { coverageTypeLabel, formatDateIN } from '@/shared/lib/format'
import { AsyncState, RecordRow, SectionCard, StatusChip } from '@/shared/components/ui'

const LIVE_REFETCH_MS = 20_000

const DISPLAY_FONT = '"Sora", Inter, sans-serif'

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

function daysUntil(dateISO: string): number {
  const ms = new Date(`${dateISO}T00:00:00`).getTime() - Date.now()
  return Math.ceil(ms / 86_400_000)
}

function initials(name: string): string {
  return name
    .split(' ')
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

const QUICK_ACTIONS = [
  {
    label: 'New quote',
    caption: 'Price a plan for a client',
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
    label: 'Browse plans',
    caption: 'Active health plan catalogue',
    icon: VerifiedUserOutlinedIcon,
    path: '/products',
    tint: { fg: '#6941c6', bg: '#f5f3ff', ring: '#ddd6fe' },
  },
] as const

/**
 * Agent coverage workspace — book-of-business coverage verification and
 * renewal tracking scoped to the agent's assigned members. Replaces the
 * generic staff workspace, which searches the entire member directory.
 */
export function AgentCoverageWorkspace() {
  const navigate = useNavigate()
  const lookupProduct = useProductLookup()

  const agentQuery = useQuery({
    queryKey: ['agents', 'me'],
    queryFn: getMyAgent,
    refetchInterval: LIVE_REFETCH_MS,
  })
  const agent = agentQuery.data ?? null
  const assignedMemberIds = agent?.assignedMemberIds ?? []

  const membersQuery = useQuery({
    queryKey: ['members', 'directory', assignedMemberIds.join(',')],
    queryFn: () => fetchMemberDirectory(assignedMemberIds),
    enabled: assignedMemberIds.length > 0,
    staleTime: LIVE_REFETCH_MS,
  })
  const memberOptions = membersQuery.data ?? []

  const [selectedMember, setSelectedMember] = useState<MemberDirectoryEntry | null>(null)

  const eligibilityQuery = useQuery({
    queryKey: ['coverage', 'eligibility', 'member', selectedMember?.id ?? ''],
    queryFn: () => fetchMemberEligibility(selectedMember?.id as string),
    enabled: Boolean(selectedMember?.id),
  })

  const renewalsQuery = useQuery({
    queryKey: ['coverages', 'renewals-due', 'agent-book', 60],
    queryFn: () => fetchDueRenewals(60),
    enabled: assignedMemberIds.length > 0,
    refetchInterval: LIVE_REFETCH_MS,
  })

  const memberNameById = new Map(memberOptions.map((member) => [member.id, member.fullName]))
  const assignedIdSet = new Set(assignedMemberIds)
  const bookRenewals = (renewalsQuery.data ?? []).filter((coverage) =>
    assignedIdSet.has(coverage.memberId),
  )

  const result = eligibilityQuery.data
  const eligible = result?.eligible === true
  const memberLabel = (memberId: string) => memberNameById.get(memberId) ?? 'Client'

  return (
    <Grid container spacing={3}>
      <Grid size={{ xs: 12, lg: 8 }}>
        <Stack spacing={2.5}>
          <SectionCard
            title="Client coverage check"
            subtitle="Pick a client from your book to verify their active cover before quoting or filing claims."
          >
            {agentQuery.isPending ? (
              <Typography variant="body2" color="text.secondary">
                Loading your book of business…
              </Typography>
            ) : agentQuery.isError ? (
              <Alert severity="warning">
                {(agentQuery.error as Error).message} — no agent profile is linked to your
                account, or agent management is not yet provisioned for you.
              </Alert>
            ) : assignedMemberIds.length === 0 ? (
              <Alert severity="info">
                No clients are assigned to your agent profile yet. Ask an administrator to
                assign members before verifying coverage.
              </Alert>
            ) : (
              <>
                <Autocomplete<MemberDirectoryEntry, false, false, false>
                  size="small"
                  fullWidth
                  options={memberOptions}
                  getOptionLabel={(option) => option.fullName}
                  value={selectedMember}
                  onChange={(_event, value) => setSelectedMember(value)}
                  isOptionEqualToValue={(option, value) => option.id === value.id}
                  loading={membersQuery.isFetching}
                  renderOption={(props, option) => (
                    <li {...props} key={option.id}>
                      <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', width: '100%' }}>
                        <Avatar
                          sx={{
                            width: 30,
                            height: 30,
                            fontSize: '0.72rem',
                            fontWeight: 800,
                            bgcolor: '#eef2ff',
                            color: '#2f4ecb',
                          }}
                        >
                          {initials(option.fullName)}
                        </Avatar>
                        <Typography variant="body2" sx={{ fontWeight: 650, flex: 1, minWidth: 0 }} noWrap>
                          {option.fullName}
                        </Typography>
                        <StatusChip status={option.status} />
                      </Stack>
                    </li>
                  )}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      label="Client"
                      placeholder="Select an assigned member…"
                      helperText="Only members assigned to your agent profile are listed"
                    />
                  )}
                />

                {selectedMember && (
                  <Box sx={{ mt: 2.5 }}>
                    {eligibilityQuery.isPending && (
                      <Typography color="text.secondary" sx={{ fontSize: '0.85rem' }}>
                        Verifying coverage for {selectedMember.fullName}…
                      </Typography>
                    )}
                    {eligibilityQuery.isError && (
                      <Alert severity="error">{eligibilityQuery.error.message}</Alert>
                    )}
                    {result && (
                      <>
                        <Box
                          sx={{
                            display: 'flex',
                            gap: 1.25,
                            alignItems: 'flex-start',
                            p: 1.75,
                            mb: 2,
                            borderRadius: '12px',
                            bgcolor: eligible ? '#ecfdf3' : '#fffaeb',
                            border: `1px solid ${eligible ? '#a6f4c5' : '#fedf89'}`,
                          }}
                        >
                          {eligible ? (
                            <CheckCircleOutlineOutlinedIcon sx={{ color: '#067647', mt: 0.1 }} />
                          ) : (
                            <ErrorOutlineOutlinedIcon sx={{ color: '#b54708', mt: 0.1 }} />
                          )}
                          <Box>
                            <Typography
                              variant="body2"
                              sx={{ fontWeight: 700, color: eligible ? '#067647' : '#b54708' }}
                            >
                              {eligible
                                ? `${selectedMember.fullName} has ${result.coverages.length} active coverage${result.coverages.length === 1 ? '' : 's'}`
                                : `No active coverage found for ${selectedMember.fullName}`}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25 }}>
                              {eligible
                                ? 'Review the policy details below before quoting or filing a claim.'
                                : 'The client can enroll through a new quote, or check again after activation.'}
                            </Typography>
                          </Box>
                        </Box>

                        {result.coverages.length > 0 && (
                          <Box sx={SCROLL_SX}>
                            <Stack spacing={1.5}>
                              {result.coverages.map((coverage) => (
                                <VerificationCard
                                  key={coverage.id}
                                  coverage={coverage}
                                  lookup={lookupProduct}
                                  onFileClaim={() => navigate('/claims')}
                                />
                              ))}
                            </Stack>
                          </Box>
                        )}
                      </>
                    )}
                  </Box>
                )}
              </>
            )}
          </SectionCard>

          <SectionCard
            title="Upcoming renewals"
            subtitle="Coverages in your book renewing in the next 60 days."
            actions={
              bookRenewals.length > 0 ? (
                <Chip
                  size="small"
                  color="warning"
                  variant="outlined"
                  label={`${bookRenewals.length} due`}
                  sx={{ fontWeight: 700 }}
                />
              ) : undefined
            }
          >
            <AsyncState
              isPending={renewalsQuery.isPending}
              isError={renewalsQuery.isError}
              error={renewalsQuery.error}
              isEmpty={bookRenewals.length === 0}
              emptyTitle="No renewals due"
              emptyDescription="None of your assigned clients have coverages renewing in the next 60 days."
            >
              <Box
                sx={{
                  height: { md: 380 },
                  maxHeight: 380,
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
                  {bookRenewals.map((coverage: Coverage) => {
                    const daysLeft = daysUntil(coverage.coverageEnd)
                    return (
                      <RecordRow
                        key={coverage.id}
                        title={coverageProductLabel(coverage, lookupProduct)}
                        chips={
                          <>
                            <StatusChip status={coverage.status} />
                            <Chip
                              size="small"
                              variant="outlined"
                              color={daysLeft <= 30 ? 'warning' : 'default'}
                              label={daysLeft >= 0 ? `Ends in ${daysLeft}d` : 'Expired'}
                              sx={{ fontWeight: 700 }}
                            />
                          </>
                        }
                        subtitle={`${memberLabel(coverage.memberId)} · ${coverageTypeLabel(coverage.coverageType)} · v${coverage.planVersion} · ends ${formatDateIN(coverage.coverageEnd)}`}
                        actions={
                          <Button
                            size="small"
                            variant="outlined"
                            startIcon={<RequestQuoteOutlinedIcon sx={{ fontSize: 15 }} />}
                            onClick={() => navigate('/quotes')}
                            sx={{ flexShrink: 0 }}
                          >
                            Quote renewal
                          </Button>
                        }
                      />
                    )
                  })}
                </Stack>
              </Box>
            </AsyncState>
          </SectionCard>
        </Stack>
      </Grid>

      <Grid size={{ xs: 12, lg: 4 }}>
        <Stack spacing={2.5}>
          <SectionCard title="Your book">
            {agentQuery.isPending ? (
              <Typography variant="body2" color="text.secondary">
                Loading…
              </Typography>
            ) : (
              <>
                <Stack direction="row" spacing={3} sx={{ mb: 2 }}>
                  <Box>
                    <Typography
                      sx={{
                        fontFamily: DISPLAY_FONT,
                        fontWeight: 800,
                        fontSize: '1.5rem',
                        color: '#101828',
                        fontVariantNumeric: 'tabular-nums',
                        lineHeight: 1.1,
                      }}
                    >
                      {assignedMemberIds.length}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                      Assigned clients
                    </Typography>
                  </Box>
                  <Box>
                    <Typography
                      sx={{
                        fontFamily: DISPLAY_FONT,
                        fontWeight: 800,
                        fontSize: '1.5rem',
                        color: bookRenewals.length > 0 ? '#b54708' : '#101828',
                        fontVariantNumeric: 'tabular-nums',
                        lineHeight: 1.1,
                      }}
                    >
                      {bookRenewals.length}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                      Renewals due · 60d
                    </Typography>
                  </Box>
                </Stack>
                {memberOptions.length > 0 && (
                  <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: 'wrap' }}>
                    {memberOptions.slice(0, 12).map((member) => (
                      <Chip
                        key={member.id}
                        size="small"
                        variant="outlined"
                        label={member.fullName}
                        sx={{ fontWeight: 600, fontSize: '0.72rem', height: 26 }}
                      />
                    ))}
                    {memberOptions.length > 12 && (
                      <Chip
                        size="small"
                        variant="outlined"
                        label={`+${memberOptions.length - 12} more`}
                        sx={{ fontWeight: 700, fontSize: '0.72rem', height: 26, color: '#667085' }}
                      />
                    )}
                  </Stack>
                )}
                {agent?.reference ? (
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>
                    Agent {agent.reference}
                    {agent.territory ? ` · ${agent.territory}` : ''}
                  </Typography>
                ) : null}
              </>
            )}
          </SectionCard>

          <SectionCard title="Quick actions">
            <Stack spacing={1.25}>
              {QUICK_ACTIONS.map((action) => {
                const Icon = action.icon
                return (
                  <RecordRow
                    key={action.label}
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
                  />
                )
              })}
            </Stack>
          </SectionCard>
        </Stack>
      </Grid>
    </Grid>
  )
}
