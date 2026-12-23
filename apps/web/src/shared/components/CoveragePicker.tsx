import { useEffect, useState } from 'react'
import { Alert, Autocomplete, FormControl, FormHelperText, InputLabel, MenuItem, Select, TextField, Typography } from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import { useAuthStore } from '@/features/auth/authStore'
import { hasAnyRole, SELF_COVERAGE_ROLES } from '@/app/shell/navigation'
import { fetchMemberEligibility, fetchMyCoverages } from '@/features/coverage/api'
import { fetchMemberDirectory, searchMembers } from '@/features/members/api'
import { getMyAgent } from '@/features/agents/api'
import { fetchProducts } from '@/features/products/api'
import {
  fetchCoverageClaimSummary,
  fetchMyClaims,
  fetchMyPriorAuthorizations,
} from '@/features/claims/api'
import { coverageTypeLabel, formatDateIN, formatINRFromPaise } from '@/shared/lib/format'
import type { CoverageClaimSummary, MemberDirectoryEntry } from '@ehim/contracts'

function estimateSettlement(summary: CoverageClaimSummary, amountPaise: number) {
  const deductiblePaise = Math.min(summary.deductiblePaise, amountPaise)
  const afterDeductible = amountPaise - deductiblePaise
  const copayPaise = Math.round((afterDeductible * summary.copayPercent) / 100)
  return {
    insurerPaysPaise: afterDeductible - copayPaise,
    memberPaysPaise: deductiblePaise + copayPaise,
  }
}

function CoverageTermsPanel({
  summary,
  estimatePaise,
}: {
  summary: CoverageClaimSummary
  estimatePaise?: number
}) {
  const estimate =
    estimatePaise && estimatePaise > 0 ? estimateSettlement(summary, estimatePaise) : null
  const exceedsRemaining =
    estimate !== null &&
    summary.remainingSumInsuredPaise !== null &&
    estimate.insurerPaysPaise > summary.remainingSumInsuredPaise

  return (
    <Alert severity="info" variant="outlined" sx={{ mt: 1 }}>
      <Typography variant="body2">
        {summary.sumInsuredPaise !== null &&
          `Sum insured ${formatINRFromPaise(summary.sumInsuredPaise)} · settled ${formatINRFromPaise(summary.settledPaise)} · remaining ${formatINRFromPaise(summary.remainingSumInsuredPaise ?? 0)}`}
        {summary.sumInsuredPaise === null && 'Plan terms unavailable for this coverage'}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        Deductible {formatINRFromPaise(summary.deductiblePaise)} · copay {summary.copayPercent}%
        {summary.waitingPeriodDays > 0 &&
          ` · claims eligible from ${summary.claimsEligibleFrom ? formatDateIN(summary.claimsEligibleFrom) : 'policy start'}`}
      </Typography>
      {estimate && (
        <Typography variant="body2" sx={{ mt: 0.5 }}>
          Estimated for {formatINRFromPaise(estimatePaise ?? 0)}: insurer pays{' '}
          {formatINRFromPaise(Math.min(estimate.insurerPaysPaise, summary.remainingSumInsuredPaise ?? estimate.insurerPaysPaise))}
          {' · you pay '}
          {formatINRFromPaise(estimate.memberPaysPaise)}
          {exceedsRemaining && ' — exceeds remaining sum insured'}
        </Typography>
      )}
    </Alert>
  )
}

export function CoveragePicker({
  coverageId,
  onChange,
  label = 'Coverage',
  required = true,
  error,
  helperText,
  estimatePaise,
  onSummaryChange,
}: {
  coverageId: string
  onChange: (value: string) => void
  label?: string
  required?: boolean
  error?: boolean
  helperText?: string
  estimatePaise?: number
  onSummaryChange?: (summary: CoverageClaimSummary | undefined) => void
}) {
  const principal = useAuthStore((state) => state.principal)
  const isSelf = hasAnyRole(principal, SELF_COVERAGE_ROLES)
  const isProviderStaff = Boolean(principal?.roles.includes('PROVIDER_STAFF'))
  const isAgentStaff = Boolean(
    principal?.roles.includes('AGENT') && !principal?.roles.includes('PLATFORM_ADMIN'),
  )
  const [memberSelection, setMemberSelection] = useState<MemberDirectoryEntry | null>(null)
  const [memberInput, setMemberInput] = useState('')
  const [memberSearch, setMemberSearch] = useState('')
  const memberId = memberSelection?.id ?? memberInput.trim()
  const coveragesQuery = useQuery({
    queryKey: ['coverages', 'mine'],
    queryFn: fetchMyCoverages,
    enabled: isSelf,
  })
  const productsQuery = useQuery({
    queryKey: ['products', 'all'],
    queryFn: () => fetchProducts('ALL'),
    enabled: true,
  })
  const staffCoveragesQuery = useQuery({
    queryKey: ['coverage', 'eligibility', memberId],
    queryFn: () => fetchMemberEligibility(memberId),
    enabled: !isSelf && memberId.length > 0,
    retry: false,
  })
  const memberDirectoryQuery = useQuery({
    queryKey: ['members', 'directory', memberId],
    queryFn: () => fetchMemberDirectory([memberId]),
    enabled: !isSelf && memberId.length > 0,
    retry: false,
  })
  // Provider staff see a patient dropdown built from members who already have
  // claims or prior authorizations under their organization.
  const orgPatientsQuery = useQuery({
    queryKey: ['provider-staff', 'patients'],
    queryFn: async () => {
      const [claims, priorAuthorizations] = await Promise.all([
        fetchMyClaims(),
        fetchMyPriorAuthorizations(),
      ])
      const ids = [
        ...new Set(
          [...claims, ...priorAuthorizations].map((record) => record.memberId),
        ),
      ]
      return fetchMemberDirectory(ids)
    },
    enabled: !isSelf && isProviderStaff,
    retry: false,
  })
  // Debounce the free-text member search so staff can find any member by name.
  useEffect(() => {
    const timer = setTimeout(() => setMemberSearch(memberInput.trim()), 300)
    return () => clearTimeout(timer)
  }, [memberInput])
  // Agents pick from their assigned book of business instead of searching
  // the entire member directory.
  const agentQuery = useQuery({
    queryKey: ['agents', 'me'],
    queryFn: getMyAgent,
    enabled: !isSelf && isAgentStaff,
    retry: false,
  })
  const agentMemberIds = agentQuery.data?.assignedMemberIds ?? []
  const agentBookQuery = useQuery({
    queryKey: ['members', 'directory', agentMemberIds.join(',')],
    queryFn: () => fetchMemberDirectory(agentMemberIds),
    enabled: !isSelf && isAgentStaff && agentMemberIds.length > 0,
    staleTime: 20_000,
  })
  const memberSearchQuery = useQuery({
    queryKey: ['members', 'search', memberSearch],
    queryFn: () => searchMembers(memberSearch),
    enabled: !isSelf && !isAgentStaff && !memberSelection && memberSearch.length >= 2,
    retry: false,
  })
  const productById = new Map((productsQuery.data ?? []).map((product) => [product.id, product]))

  const summaryQuery = useQuery({
    queryKey: ['claims', 'coverage-summary', coverageId],
    queryFn: () => fetchCoverageClaimSummary(coverageId),
    enabled: coverageId.trim().length > 0,
    retry: false,
  })

  const summary = summaryQuery.data
  useEffect(() => {
    onSummaryChange?.(summary)
  }, [summary, onSummaryChange])

  const termsPanel = summary ? (
    <CoverageTermsPanel summary={summary} estimatePaise={estimatePaise} />
  ) : null

  const staffCoverages = staffCoveragesQuery.data?.coverages ?? []
  const staffMemberName = memberSelection?.fullName ?? memberDirectoryQuery.data?.[0]?.fullName
  const orgPatients = orgPatientsQuery.data ?? []
  const memberOptions = isAgentStaff
    ? (agentBookQuery.data ?? [])
    : [
        ...new Map(
          [...orgPatients, ...(memberSearchQuery.data ?? [])].map((member) => [
            member.id,
            member,
          ]),
        ).values(),
      ]

  const coverageSelect = (coverages: typeof staffCoverages) => (
    <FormControl size="small" fullWidth required={required} error={error}>
      <InputLabel id="coverage-picker-label">{label}</InputLabel>
      <Select
        labelId="coverage-picker-label"
        label={label}
        value={coverageId}
        onChange={(event) => onChange(event.target.value)}
      >
        {coverages.map((coverage) => {
          const product = productById.get(coverage.productId)
          const planName = coverage.productName
            ? coverage.productName
            : product
              ? `${product.name} (${product.code})`
              : coverage.productId
          return (
            <MenuItem key={coverage.id} value={coverage.id}>
              {planName} · v{coverage.planVersion} · {coverageTypeLabel(coverage.coverageType)} ·{' '}
              {formatDateIN(coverage.coverageStart)} – {formatDateIN(coverage.coverageEnd)}
            </MenuItem>
          )
        })}
      </Select>
      {helperText ? <FormHelperText>{helperText}</FormHelperText> : null}
    </FormControl>
  )

  if (isSelf) {
    const active = (coveragesQuery.data ?? []).filter((coverage) => coverage.status === 'ACTIVE')
    return (
      <>
        {coverageSelect(active)}
        {termsPanel}
      </>
    )
  }

  return (
    <>
      <Autocomplete<MemberDirectoryEntry, false, false, true>
        freeSolo
        size="small"
        fullWidth
        options={memberOptions}
        getOptionLabel={(option) =>
          typeof option === 'string'
            ? option
            : isAgentStaff
              ? option.fullName
              : `${option.fullName} · ${option.id}`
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
            onChange('')
          }
        }}
        value={memberSelection}
        onChange={(_event, value) => {
          if (value && typeof value !== 'string') {
            setMemberSelection(value)
            setMemberInput(`${value.fullName} · ${value.id}`)
          } else {
            setMemberSelection(null)
            setMemberInput(typeof value === 'string' ? value : '')
          }
          onChange('')
        }}
        renderInput={(params) => (
          <TextField
            {...params}
            label={isAgentStaff ? 'Client' : 'Member / patient'}
            placeholder={
              isAgentStaff ? 'Select a client from your book…' : 'Search by name or enter mbr_...'
            }
            helperText={
              isAgentStaff
                ? agentQuery.isPending || (agentMemberIds.length > 0 && agentBookQuery.isPending)
                  ? 'Loading your book of business…'
                  : agentMemberIds.length === 0
                    ? 'No clients are assigned to your agent profile yet.'
                    : 'Only members assigned to you are listed'
                : staffMemberName
                  ? `Member: ${staffMemberName}`
                  : 'Search members by name or enter a member ID to list active coverages'
            }
          />
        )}
      />
      {memberId.length > 0 && staffCoveragesQuery.isPending && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          Loading coverages…
        </Typography>
      )}
      {memberId.length > 0 &&
        staffCoveragesQuery.isSuccess &&
        (staffCoverages.length > 0 ? (
          coverageSelect(staffCoverages)
        ) : (
          <Alert severity="warning" variant="outlined" sx={{ mt: 1 }}>
            No active coverages found for this member.
          </Alert>
        ))}
      {memberId.length === 0 && (
        <TextField
          size="small"
          required={required}
          fullWidth
          label={label}
          placeholder="cov_..."
          value={coverageId}
          onChange={(event) => onChange(event.target.value)}
          error={error}
          helperText={helperText ?? 'Or enter a coverage ID directly'}
          sx={{ mt: 1 }}
        />
      )}
      {termsPanel}
    </>
  )
}
