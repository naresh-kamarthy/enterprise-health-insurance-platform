import {
  Alert,
  Autocomplete,
  Box,
  Chip,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import type { MemberDirectoryEntry } from '@ehim/contracts'
import { searchMembers, fetchMemberDirectory } from '../members/api'
import { useAuthStore } from '../auth/authStore'
import { hasAnyRole, CLAIM_SUBMIT_ROLES } from '@/app/shell/navigation'
import {
  fetchDueRenewals,
  fetchMemberEligibility,
} from './api'
import { coverageProductLabel, useProductLookup } from './coverageShared'
import { VerificationCard } from './ProviderCoverageWorkspace'
import { coverageTypeLabel, formatDateIN } from '@/shared/lib/format'
import { AsyncState, RecordRow, SectionCard, StatusChip } from '@/shared/components/ui'

const SCROLL_SX = {
  height: { xs: 'auto', md: 420 },
  maxHeight: { xs: 420, md: 'none' },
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

export function StaffCoverageWorkspace() {
  const navigate = useNavigate()
  const principal = useAuthStore((state) => state.principal)
  const canFileClaim = hasAnyRole(principal, CLAIM_SUBMIT_ROLES)

  const [searchedMemberId, setSearchedMemberId] = useState('')
  const [memberSelection, setMemberSelection] = useState<MemberDirectoryEntry | null>(null)
  const [memberInput, setMemberInput] = useState('')
  const [memberSearch, setMemberSearch] = useState('')
  const [withinDays, setWithinDays] = useState<30 | 60 | 90>(60)

  useEffect(() => {
    const timer = setTimeout(() => setMemberSearch(memberInput.trim()), 300)
    return () => clearTimeout(timer)
  }, [memberInput])

  const memberSearchQuery = useQuery({
    queryKey: ['members', 'search', memberSearch],
    queryFn: () => searchMembers(memberSearch),
    enabled: !memberSelection && memberSearch.length >= 2,
    retry: false,
  })

  const dueRenewalsQuery = useQuery({
    queryKey: ['coverages', 'renewals-due', withinDays],
    queryFn: () => fetchDueRenewals(withinDays),
  })

  const eligibilityLookupQuery = useQuery({
    queryKey: ['coverage', 'eligibility', 'member', searchedMemberId],
    queryFn: () => fetchMemberEligibility(searchedMemberId),
    enabled: Boolean(searchedMemberId),
  })

  const lookupProduct = useProductLookup()
  const allDueRenewals = dueRenewalsQuery.data ?? []
  const dueRenewals = searchedMemberId
    ? allDueRenewals.filter((coverage) => coverage.memberId === searchedMemberId)
    : allDueRenewals

  // Resolve member names for the renewal queue — raw member IDs are unreadable.
  const renewalMemberIds = useMemo(
    () => [...new Set(dueRenewals.map((coverage) => coverage.memberId))].sort(),
    [dueRenewals],
  )
  const renewalMembersQuery = useQuery({
    queryKey: ['members', 'directory', 'renewals', renewalMemberIds.join(',')],
    queryFn: () => fetchMemberDirectory(renewalMemberIds),
    enabled: renewalMemberIds.length > 0,
    staleTime: 30_000,
  })
  const renewalMemberName = useMemo(() => {
    const map = new Map(
      (renewalMembersQuery.data ?? []).map((member) => [member.id, member.fullName]),
    )
    return (memberId: string) => map.get(memberId) ?? memberId
  }, [renewalMembersQuery.data])

  const eligibility = eligibilityLookupQuery.data
  const searchedMemberName = memberSelection?.fullName ?? null

  return (
    <Stack spacing={3}>
      <SectionCard
        title="Member eligibility check"
        subtitle="Search for a member by name to verify their active coverage."
      >
          <Autocomplete<MemberDirectoryEntry, false, false, true>
            freeSolo
            size="small"
            fullWidth
            options={memberSearchQuery.data ?? []}
            getOptionLabel={(option) =>
              typeof option === 'string' ? option : option.fullName
            }
            isOptionEqualToValue={(option, value) =>
              typeof value !== 'string' && option.id === value.id
            }
            filterOptions={(options) => options}
            inputValue={memberInput}
            onInputChange={(_event, value, reason) => {
              if (reason === 'input' || reason === 'clear') {
                setMemberInput(value)
                setMemberSelection(null)
                setSearchedMemberId('')
              }
            }}
            value={memberSelection}
            onChange={(_event, value) => {
              if (value && typeof value !== 'string') {
                setMemberSelection(value)
                setMemberInput(value.fullName)
                setSearchedMemberId(value.id)
              } else {
                setMemberSelection(null)
                setMemberInput(typeof value === 'string' ? value : '')
                setSearchedMemberId('')
              }
            }}
            renderInput={(params) => (
              <TextField
                {...params}
                label="Member"
                placeholder="Search members by name"
                helperText="Select a member to check their coverage eligibility"
              />
            )}
          />

          {searchedMemberId && eligibilityLookupQuery.isPending && (
            <Typography color="text.secondary" sx={{ mt: 2 }}>
              Checking eligibility…
            </Typography>
          )}
          {searchedMemberId && eligibilityLookupQuery.isError && (
            <Alert severity="error" sx={{ mt: 2 }}>
              {eligibilityLookupQuery.error.message}
            </Alert>
          )}
          {searchedMemberId && eligibility && (
            <Box sx={{ mt: 2 }}>
              <Alert
                severity={eligibility.eligible ? 'success' : 'warning'}
                variant="outlined"
                sx={{ mb: 1.5 }}
              >
                {eligibility.eligible
                  ? `${searchedMemberName ?? 'This member'} has ${eligibility.coverages.length} active coverage${eligibility.coverages.length === 1 ? '' : 's'}.`
                  : `${searchedMemberName ?? 'This member'} has no active coverage on file.`}
              </Alert>
              {eligibility.coverages.length > 0 && (
                <Box sx={SCROLL_SX}>
                  <Stack spacing={1.25}>
                    {eligibility.coverages.map((coverage) => (
                      <VerificationCard
                        key={coverage.id}
                        coverage={coverage}
                        lookup={lookupProduct}
                        onFileClaim={
                          canFileClaim ? () => navigate('/claims') : undefined
                        }
                      />
                    ))}
                  </Stack>
                </Box>
              )}
            </Box>
          )}
      </SectionCard>

      <SectionCard
        title={`Due renewals (next ${withinDays} days)`}
        subtitle={
          searchedMemberId
            ? `Filtered to ${searchedMemberName ?? searchedMemberId}`
            : 'Coverages approaching their end date across all members.'
        }
        actions={
          <FormControl size="small" sx={{ minWidth: 120 }}>
            <InputLabel id="due-window-label">Window</InputLabel>
            <Select
              labelId="due-window-label"
              label="Window"
              value={withinDays}
              onChange={(event) => setWithinDays(Number(event.target.value) as 30 | 60 | 90)}
            >
              <MenuItem value={30}>30 days</MenuItem>
              <MenuItem value={60}>60 days</MenuItem>
              <MenuItem value={90}>90 days</MenuItem>
            </Select>
          </FormControl>
        }
      >
          <AsyncState
            isPending={dueRenewalsQuery.isPending}
            isError={dueRenewalsQuery.isError}
            error={dueRenewalsQuery.error}
            isEmpty={dueRenewals.length === 0}
            emptyTitle="No coverages due"
            emptyDescription={
              searchedMemberId
                ? 'This member has no coverages renewing in the selected window.'
                : `Nothing is scheduled to renew in the next ${withinDays} days.`
            }
          >
            <Box sx={{ ...SCROLL_SX, height: { xs: 'auto', md: 460 }, maxHeight: { xs: 460, md: 'none' } }}>
              <Stack spacing={1.25}>
                {dueRenewals.map((coverage) => {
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
                            color={daysLeft <= 14 ? 'error' : daysLeft <= 30 ? 'warning' : 'default'}
                            variant="outlined"
                            label={
                              daysLeft >= 0 ? `Ends in ${daysLeft}d` : 'Ended'
                            }
                            sx={{ fontWeight: 700 }}
                          />
                        </>
                      }
                      subtitle={`${renewalMemberName(coverage.memberId)} · v${coverage.planVersion} · ${coverageTypeLabel(coverage.coverageType)} · ends ${formatDateIN(coverage.coverageEnd)}`}
                    />
                  )
                })}
              </Stack>
            </Box>
          </AsyncState>
      </SectionCard>
    </Stack>
  )
}
