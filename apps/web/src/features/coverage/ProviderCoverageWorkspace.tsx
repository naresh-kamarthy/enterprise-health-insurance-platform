import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  Grid,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import CheckCircleOutlineOutlinedIcon from '@mui/icons-material/CheckCircleOutlineOutlined'
import ErrorOutlineOutlinedIcon from '@mui/icons-material/ErrorOutlineOutlined'
import MedicalServicesOutlinedIcon from '@mui/icons-material/MedicalServicesOutlined'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import type { Coverage, MemberDirectoryEntry } from '@ehim/contracts'
import { searchMembers } from '../members/api'
import { fetchMemberEligibility } from './api'
import { coverageProductLabel, CoverageMembers, useProductLookup } from './coverageShared'
import { coverageTypeLabel, formatDateIN, formatINR } from '@/shared/lib/format'
import { SectionCard, StatusChip } from '@/shared/components/ui'
import type { HealthPlanProduct } from '@ehim/contracts'

const DISPLAY_FONT = '"Sora", Inter, sans-serif'

function daysUntil(dateISO: string): number {
  const ms = new Date(`${dateISO}T00:00:00`).getTime() - Date.now()
  return Math.ceil(ms / 86_400_000)
}

export function VerificationCard({
  coverage,
  lookup,
  onFileClaim,
}: {
  coverage: Coverage
  lookup: (productId: string) => HealthPlanProduct | undefined
  onFileClaim?: () => void
}) {
  const product = lookup(coverage.productId)
  const daysLeft = daysUntil(coverage.coverageEnd)
  const isActive = coverage.status === 'ACTIVE'
  return (
    <Box
      sx={{
        border: '1px solid #eef1f6',
        borderRadius: '16px',
        bgcolor: '#ffffff',
        p: { xs: 2, sm: 2.25 },
        transition: 'border-color 0.16s ease, box-shadow 0.16s ease',
        '&:hover': { borderColor: '#d7deee', boxShadow: '0 10px 24px -20px rgba(16,24,40,0.25)' },
      }}
    >
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1}
        sx={{ justifyContent: 'space-between', alignItems: { sm: 'flex-start' } }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
            <Typography
              sx={{
                fontFamily: DISPLAY_FONT,
                fontWeight: 700,
                fontSize: '0.98rem',
                color: '#101828',
                letterSpacing: '-0.01em',
              }}
            >
              {coverageProductLabel(coverage, lookup)}
            </Typography>
            <StatusChip status={coverage.status} />
            {isActive && (
              <Chip
                size="small"
                color={daysLeft <= 30 ? 'warning' : 'success'}
                variant="outlined"
                label={
                  daysLeft >= 0
                    ? daysLeft <= 30
                      ? `Renews in ${daysLeft}d`
                      : `Valid · ${daysLeft}d left`
                    : 'Expired'
                }
                sx={{ fontWeight: 700 }}
              />
            )}
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.6, fontSize: '0.83rem' }}>
            Plan v{coverage.planVersion} · {coverageTypeLabel(coverage.coverageType)}
            {product &&
              ` · Sum insured ${formatINR(product.sumInsured)}${
                product.deductible > 0 ? ` · Deductible ${formatINR(product.deductible)}` : ''
              }`}
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25 }}>
            Cover valid {formatDateIN(coverage.coverageStart)} – {formatDateIN(coverage.coverageEnd)}
          </Typography>
        </Box>
        {isActive && onFileClaim && (
          <Button
            size="small"
            variant="outlined"
            startIcon={<MedicalServicesOutlinedIcon sx={{ fontSize: 16 }} />}
            onClick={onFileClaim}
            sx={{ flexShrink: 0, alignSelf: { xs: 'flex-start', sm: 'center' } }}
          >
            File claim
          </Button>
        )}
      </Stack>

      <CoverageMembers coverage={coverage} />
    </Box>
  )
}

const CHECKLIST_ITEMS = [
  'Verify coverage before scheduled treatment or admission',
  'Check the cover is ACTIVE and the validity window covers the service date',
  'Confirm sum insured and deductible against the planned procedure cost',
  'Ensure the patient is listed as a covered member on the policy',
]

/**
 * Provider-staff coverage workspace — patient eligibility verification for
 * treating organizations. Replaces the insurer-style renewal queue, which is
 * not actionable for care providers.
 */
export function ProviderCoverageWorkspace() {
  const navigate = useNavigate()
  const lookupProduct = useProductLookup()

  const [memberSelection, setMemberSelection] = useState<MemberDirectoryEntry | null>(null)
  const [memberInput, setMemberInput] = useState('')
  const [memberSearch, setMemberSearch] = useState('')
  const [searchedMemberId, setSearchedMemberId] = useState('')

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

  const eligibilityQuery = useQuery({
    queryKey: ['coverage', 'eligibility', 'member', searchedMemberId],
    queryFn: () => fetchMemberEligibility(searchedMemberId),
    enabled: Boolean(searchedMemberId),
  })

  const result = eligibilityQuery.data
  const eligible = result?.eligible === true
  const patientName = memberSelection?.fullName ?? memberInput

  return (
    <Grid container spacing={3}>
      <Grid size={{ xs: 12, lg: 8 }}>
        <SectionCard
          title="Patient coverage verification"
          subtitle="Search for a member to confirm their active health cover before treatment or claims filing."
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
                label="Patient or member"
                placeholder="Search members by name"
                helperText="Select a member from the directory to verify their coverage"
              />
            )}
          />

          {searchedMemberId && (
            <Box sx={{ mt: 2.5 }}>
              {eligibilityQuery.isPending && (
                <Typography color="text.secondary" sx={{ fontSize: '0.85rem' }}>
                  Verifying coverage for {patientName}…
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
                      <Typography variant="body2" sx={{ fontWeight: 700, color: eligible ? '#067647' : '#b54708' }}>
                        {eligible
                          ? `${patientName} has ${result.coverages.length} active coverage${result.coverages.length === 1 ? '' : 's'}`
                          : `No active coverage found for ${patientName}`}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25 }}>
                        {eligible
                          ? 'Review the policy details below before proceeding with treatment.'
                          : 'Ask the patient to contact their insurer or check again after enrollment is activated.'}
                      </Typography>
                    </Box>
                  </Box>

                  {result.coverages.length > 0 && (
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

        </SectionCard>
      </Grid>

      <Grid size={{ xs: 12, lg: 4 }}>
        <Stack spacing={2.5}>
          <SectionCard title="Verification checklist">
            <Stack spacing={1.25}>
              {CHECKLIST_ITEMS.map((item, index) => (
                <Stack key={item} direction="row" spacing={1.25} sx={{ alignItems: 'flex-start' }}>
                  <Box
                    sx={{
                      width: 22,
                      height: 22,
                      borderRadius: '7px',
                      flexShrink: 0,
                      display: 'grid',
                      placeItems: 'center',
                      bgcolor: '#eef2ff',
                      color: '#2f4ecb',
                      fontSize: '0.7rem',
                      fontWeight: 800,
                      mt: '1px',
                    }}
                  >
                    {index + 1}
                  </Box>
                  <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.83rem', lineHeight: 1.5 }}>
                    {item}
                  </Typography>
                </Stack>
              ))}
            </Stack>
          </SectionCard>

          <SectionCard title="Ready to bill?">
            <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.83rem', lineHeight: 1.6, mb: 2 }}>
              Once coverage is verified, file a claim or request a prior authorization for the
              patient from the claims workspace.
            </Typography>
            <Button
              variant="contained"
              fullWidth
              startIcon={<MedicalServicesOutlinedIcon sx={{ fontSize: 18 }} />}
              onClick={() => navigate('/claims')}
            >
              Go to claims & authorizations
            </Button>
          </SectionCard>
        </Stack>
      </Grid>
    </Grid>
  )
}
