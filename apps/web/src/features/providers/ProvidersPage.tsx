import {
  Box,
  Button,
  Chip,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Pagination,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import type { Provider, ProviderStatus, ProviderType } from '@ehim/contracts'
import {
  CenterFocusStrongOutlined as DiagnosticIcon,
  CorporateFareOutlined as OtherIcon,
  LocalHospitalOutlined as HospitalIcon,
  LocalPharmacyOutlined as PharmacyIcon,
  MedicalServicesOutlined as ClinicIcon,
} from '@mui/icons-material'
import type { SvgIconComponent } from '@mui/icons-material'
import { providerTypeSchema } from '@ehim/contracts'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Controller, useForm } from 'react-hook-form'
import { z } from 'zod'
import { useNavigate } from 'react-router'
import { useState } from 'react'
import { useAuthStore } from '../auth/authStore'
import { AppShell } from '@/app/shell/AppShell'
import { hasAnyRole, PROVIDER_MANAGE_ROLES, SELF_COVERAGE_ROLES } from '@/app/shell/navigation'
import {
  createProviderOrganization,
  fetchMyProviderOrganization,
  fetchProviders,
  updateProviderOrganization,
} from './api'
import { isValidPhoneNumber, phoneFieldKeyDown, VALIDATION_RULES } from '@/shared/components/formUtils'
import { AsyncState, RecordRow, SectionCard, StatusChip } from '@/shared/components/ui'
import { useToast } from '@/shared/components/toastContext'

const providerFormSchema = z.object({
  name: z.string().trim().min(1, 'Organization name is required').max(200, 'Name is too long'),
  type: providerTypeSchema,
  contactEmail: z
    .string()
    .trim()
    .max(320, 'Email is too long')
    .refine((value) => value === '' || VALIDATION_RULES.email(value), 'Enter a valid email address'),
  contactPhone: z
    .string()
    .trim()
    .max(20, 'Phone number is too long')
    .refine(isValidPhoneNumber, 'Phone number may only contain digits (optional leading +)'),
})

type ProviderFormValues = z.infer<typeof providerFormSchema>

const DISPLAY_FONT = '"Sora", Inter, sans-serif'

const PROVIDER_TYPE_META: Record<ProviderType, { label: string; icon: SvgIconComponent; tint: string }> = {
  HOSPITAL: { label: 'Hospital', icon: HospitalIcon, tint: '#2f4ecb' },
  CLINIC: { label: 'Clinic', icon: ClinicIcon, tint: '#0f766e' },
  DIAGNOSTIC_CENTER: { label: 'Diagnostic center', icon: DiagnosticIcon, tint: '#7c3aed' },
  PHARMACY: { label: 'Pharmacy', icon: PharmacyIcon, tint: '#d97706' },
  OTHER: { label: 'Other', icon: OtherIcon, tint: '#475467' },
}

const DIRECTORY_SCROLL_SX = {
  height: { xs: 'auto', md: 620 },
  maxHeight: { xs: 620, md: 'none' },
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

function ProviderDirectoryCard({ provider, own }: { provider: Provider; own?: boolean }) {
  /* v8 ignore next -- ProviderType is exhaustive; OTHER is only a defensive fallback */
  const meta = PROVIDER_TYPE_META[provider.type] ?? PROVIDER_TYPE_META.OTHER
  const Icon = meta.icon
  const location = provider.address
    ? [provider.address.line1, `${provider.address.city}, ${provider.address.state} ${provider.address.postalCode}`]
        .filter(Boolean)
        .join(' · ')
    : null
  const contact = [provider.contactEmail, provider.contactPhone].filter(Boolean).join(' · ')
  return (
    <Box
      sx={{
        border: '1px solid #eef1f6',
        borderRadius: '16px',
        bgcolor: '#ffffff',
        p: { xs: 2, sm: 2.25 },
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        transition: 'border-color 0.16s ease, box-shadow 0.16s ease',
        '&:hover': { borderColor: '#d7deee', boxShadow: '0 10px 24px -20px rgba(16,24,40,0.25)' },
      }}
    >
      <Stack direction="row" spacing={1.25} sx={{ alignItems: 'flex-start' }}>
        <Box
          sx={{
            width: 42,
            height: 42,
            borderRadius: '12px',
            flexShrink: 0,
            display: 'grid',
            placeItems: 'center',
            bgcolor: `${meta.tint}14`,
            color: meta.tint,
          }}
        >
          <Icon sx={{ fontSize: 22 }} />
        </Box>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography
            sx={{
              fontFamily: DISPLAY_FONT,
              fontWeight: 700,
              fontSize: '0.95rem',
              color: '#101828',
              letterSpacing: '-0.01em',
              lineHeight: 1.3,
            }}
          >
            {provider.name}
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.3 }}>
            {meta.label}
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 0.5, flexShrink: 0 }}>
          {own && <Chip size="small" color="primary" label="Your organization" sx={{ fontWeight: 700 }} />}
          <StatusChip status={provider.status} />
        </Box>
      </Stack>
      <Stack spacing={0.6} sx={{ mt: 1.75, flex: 1 }}>
        {location && (
          <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.8rem', lineHeight: 1.45 }}>
            {location}
          </Typography>
        )}
        {contact && (
          <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.8rem' }}>
            {contact}
          </Typography>
        )}
        {!location && !contact && (
          <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.8rem' }}>
            Contact details unavailable
          </Typography>
        )}
      </Stack>
    </Box>
  )
}

export function ProvidersPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const principal = useAuthStore((state) => state.principal)
  const canSeeAllStatuses = hasAnyRole(principal, PROVIDER_MANAGE_ROLES)
  const isSelfRole = hasAnyRole(principal, SELF_COVERAGE_ROLES)
  const isProviderStaff = hasAnyRole(principal, ['PROVIDER_STAFF'])
  const isAgent =
    hasAnyRole(principal, ['AGENT']) && !hasAnyRole(principal, ['PLATFORM_ADMIN'])
  const isUnderwriter =
    hasAnyRole(principal, ['UNDERWRITER']) && !hasAnyRole(principal, ['PLATFORM_ADMIN'])
  const isAdmin = hasAnyRole(principal, ['PLATFORM_ADMIN'])
  const isDirectoryRole = isSelfRole || isProviderStaff || isAgent || isUnderwriter

  const [statusFilter, setStatusFilter] = useState<ProviderStatus | 'ALL'>(
    isProviderStaff ? 'ACTIVE' : canSeeAllStatuses ? 'ALL' : 'ACTIVE',
  )
  const [searchQuery, setSearchQuery] = useState('')
  const [directoryPage, setDirectoryPage] = useState(1)

  const orgForm = useForm<ProviderFormValues>({
    resolver: zodResolver(providerFormSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: { name: '', type: 'HOSPITAL', contactEmail: '', contactPhone: '' },
  })
  const {
    register: registerOrg,
    control: orgControl,
    handleSubmit: handleOrgSubmit,
    reset: resetOrgForm,
    formState: { errors: orgErrors, isSubmitting: isOrgSubmitting },
  } = orgForm

  const myOrgQuery = useQuery({
    queryKey: ['providers', 'me'],
    queryFn: fetchMyProviderOrganization,
    enabled: isProviderStaff,
  })

  const providersQuery = useQuery({
    queryKey: ['providers', statusFilter, searchQuery],
    queryFn: () => fetchProviders(statusFilter, searchQuery),
  })

  const createOrgMutation = useMutation({
    mutationFn: createProviderOrganization,
    onSuccess: () => {
      toast.success('Provider organization registered.')
      resetOrgForm()
      void queryClient.invalidateQueries({ queryKey: ['providers'] })
    },
    onError: (error) => toast.error((error as Error).message),
  })

  const updateStatusMutation = useMutation({
    mutationFn: (input: { providerId: string; status: ProviderStatus }) =>
      updateProviderOrganization(input.providerId, { status: input.status }),
    onSuccess: () => {
      toast.success('Provider status updated.')
      void queryClient.invalidateQueries({ queryKey: ['providers'] })
    },
    onError: (error) => toast.error((error as Error).message),
  })

  const providers = providersQuery.data ?? []
  const DIRECTORY_PAGE_SIZE = 9
  const directoryPageCount = Math.max(1, Math.ceil(providers.length / DIRECTORY_PAGE_SIZE))
  const safeDirectoryPage = Math.min(directoryPage, directoryPageCount)
  const pagedProviders = providers.slice(
    (safeDirectoryPage - 1) * DIRECTORY_PAGE_SIZE,
    safeDirectoryPage * DIRECTORY_PAGE_SIZE,
  )

  return (
    <AppShell>
      <Stack spacing={3} sx={{ pt: { xs: 2, md: 3 } }}>
        {isProviderStaff && myOrgQuery.data === null && (
          <SectionCard title="Register your provider organization">
              <Stack
                component="form"
                spacing={2}
                onSubmit={handleOrgSubmit((values) =>
                  createOrgMutation.mutate({
                    name: values.name.trim(),
                    type: values.type,
                    contactEmail: values.contactEmail || null,
                    contactPhone: values.contactPhone || null,
                  }),
                )}
                noValidate
              >
                  <Typography variant="body2" color="text.secondary">
                    Register your healthcare organization to begin onboarding (new providers start as PENDING until approved by a Platform Admin).
                  </Typography>
                  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                    <TextField
                      size="small"
                      label="Organization name"
                      fullWidth
                      required
                      {...registerOrg('name')}
                      error={Boolean(orgErrors.name)}
                      helperText={orgErrors.name?.message}
                    />
                    <Controller
                      name="type"
                      control={orgControl}
                      render={({ field }) => (
                        <FormControl size="small" sx={{ minWidth: 180 }}>
                          <InputLabel id="provider-type-label">Type</InputLabel>
                          <Select
                            {...field}
                            labelId="provider-type-label"
                            label="Type"
                          >
                            <MenuItem value="HOSPITAL">Hospital</MenuItem>
                            <MenuItem value="CLINIC">Clinic</MenuItem>
                            <MenuItem value="DIAGNOSTIC_CENTER">Diagnostic Center</MenuItem>
                            <MenuItem value="PHARMACY">Pharmacy</MenuItem>
                            <MenuItem value="OTHER">Other</MenuItem>
                          </Select>
                        </FormControl>
                      )}
                    />
                  </Stack>
                  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                    <TextField
                      size="small"
                      label="Contact email"
                      type="email"
                      fullWidth
                      {...registerOrg('contactEmail')}
                      error={Boolean(orgErrors.contactEmail)}
                      helperText={orgErrors.contactEmail?.message}
                    />
                    <TextField
                      size="small"
                      label="Contact phone"
                      fullWidth
                      {...registerOrg('contactPhone')}
                      onKeyDown={phoneFieldKeyDown}
                      slotProps={{ htmlInput: { inputMode: 'tel' } }}
                      error={Boolean(orgErrors.contactPhone)}
                      helperText={orgErrors.contactPhone?.message}
                    />
                  </Stack>
                  <Box>
                    <Button type="submit" variant="contained" disabled={isOrgSubmitting || createOrgMutation.isPending}>
                      {createOrgMutation.isPending ? 'Registering…' : 'Register provider'}
                    </Button>
                  </Box>
              </Stack>
          </SectionCard>
        )}

        {isProviderStaff && myOrgQuery.data && (
          <SectionCard title="Your organization">
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              spacing={2.5}
              sx={{ alignItems: { sm: 'center' } }}
            >
              <Box
                sx={{
                  width: 56,
                  height: 56,
                  borderRadius: 2.5,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: '#eff6ff',
                  color: '#2f4ecb',
                  flexShrink: 0,
                }}
              >
                <HospitalIcon />
              </Box>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Stack
                  direction="row"
                  spacing={1}
                  sx={{ flexWrap: 'wrap', alignItems: 'center' }}
                >
                  <Typography sx={{ fontFamily: DISPLAY_FONT, fontWeight: 700, fontSize: 18 }}>
                    {myOrgQuery.data.name}
                  </Typography>
                  <Chip size="small" label={myOrgQuery.data.type} variant="outlined" />
                  <StatusChip status={myOrgQuery.data.status} />
                </Stack>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                  {[myOrgQuery.data.contactEmail, myOrgQuery.data.contactPhone].filter(Boolean).join(' · ') ||
                    'No contact details on file'}
                  {myOrgQuery.data.address
                    ? ` · ${[myOrgQuery.data.address.line1, myOrgQuery.data.address.city, myOrgQuery.data.address.state].filter(Boolean).join(', ')}`
                    : ''}
                </Typography>
              </Box>
              <Stack
                direction="row"
                spacing={1}
                sx={{ flexShrink: 0, flexWrap: 'wrap' }}
              >
                <Button variant="contained" onClick={() => navigate('/claims')}>
                  Submit a claim
                </Button>
                <Button variant="outlined" onClick={() => navigate('/coverage')}>
                  Verify coverage
                </Button>
              </Stack>
            </Stack>
          </SectionCard>
        )}

        <SectionCard
          title={isSelfRole ? 'Find care' : 'Provider network'}
          subtitle={
            isSelfRole
              ? 'Search verified hospitals, clinics, diagnostic centers, and pharmacies in your network.'
              : isAgent
                ? 'Verified hospitals, clinics, diagnostic centers, and pharmacies — reference a provider when filing claims for your clients.'
                : isUnderwriter
                  ? 'Verified hospitals, clinics, diagnostic centers, and pharmacies across the network.'
                  : undefined
          }
        >
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 2 }}>
              <TextField
                size="small"
                label="Search providers"
                placeholder="Hospital or clinic name..."
                value={searchQuery}
                onChange={(event) => {
                  setSearchQuery(event.target.value)
                  setDirectoryPage(1)
                }}
                fullWidth
              />
              {canSeeAllStatuses && !isProviderStaff && (
                  <FormControl size="small" sx={{ minWidth: 150 }}>
                    <InputLabel id="provider-status-filter-label">Status</InputLabel>
                    <Select
                      labelId="provider-status-filter-label"
                      label="Status"
                      value={statusFilter}
                      onChange={(event) => setStatusFilter(event.target.value as ProviderStatus | 'ALL')}
                    >
                      <MenuItem value="ALL">All</MenuItem>
                      <MenuItem value="ACTIVE">Active</MenuItem>
                      <MenuItem value="PENDING">Pending</MenuItem>
                      <MenuItem value="SUSPENDED">Suspended</MenuItem>
                    </Select>
                  </FormControl>
                )}
            </Stack>

            <AsyncState
              isPending={providersQuery.isPending}
              isError={providersQuery.isError}
              error={providersQuery.error}
              isEmpty={providers.length === 0}
              emptyTitle="No providers found"
              emptyDescription="Try adjusting your search or status filter."
            >
            {providers.length > 0 && isDirectoryRole && (
              <>
                <Box sx={DIRECTORY_SCROLL_SX}>
                  <Grid container spacing={1.5}>
                    {pagedProviders.map((provider) => (
                      <Grid key={provider.id} size={{ xs: 12, sm: 6, lg: 4 }}>
                        <ProviderDirectoryCard
                          provider={provider}
                          own={isProviderStaff && myOrgQuery.data?.id === provider.id}
                        />
                      </Grid>
                    ))}
                  </Grid>
                </Box>
                {directoryPageCount > 1 && (
                  <Stack sx={{ alignItems: 'center', mt: 2 }}>
                    <Pagination
                      count={directoryPageCount}
                      page={safeDirectoryPage}
                      onChange={(_event, value) => setDirectoryPage(value)}
                      color="primary"
                      shape="rounded"
                    />
                  </Stack>
                )}
              </>
            )}
            {providers.length > 0 && !isDirectoryRole && (
              <Box sx={DIRECTORY_SCROLL_SX}>
                <Stack spacing={1.25}>
                  {providers.map((provider) => (
                  <RecordRow
                    key={provider.id}
                    title={provider.name}
                    chips={
                      <>
                        <Chip size="small" label={provider.type} variant="outlined" />
                        <StatusChip status={provider.status} />
                      </>
                    }
                    subtitle={
                      provider.address
                        ? `${provider.address.city}, ${provider.address.state} · ${provider.contactEmail ?? 'No email'}`
                        : (provider.contactEmail ?? 'No contact email')
                    }
                    actions={
                      isAdmin ? (
                        <Stack direction="row" spacing={1}>
                          {provider.status !== 'ACTIVE' && (
                            <Button
                              size="small"
                              variant="contained"
                              disabled={updateStatusMutation.isPending}
                              onClick={() =>
                                updateStatusMutation.mutate({ providerId: provider.id, status: 'ACTIVE' })
                              }
                            >
                              Approve
                            </Button>
                          )}
                          {provider.status === 'ACTIVE' && (
                            <Button
                              size="small"
                              color="error"
                              variant="outlined"
                              disabled={updateStatusMutation.isPending}
                              onClick={() =>
                                updateStatusMutation.mutate({ providerId: provider.id, status: 'SUSPENDED' })
                              }
                            >
                              Suspend
                            </Button>
                          )}
                        </Stack>
                      ) : undefined
                    }
                  />
                  ))}
                </Stack>
              </Box>
            )}
            </AsyncState>
        </SectionCard>
      </Stack>
    </AppShell>
  )
}
