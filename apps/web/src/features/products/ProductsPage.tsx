import {
  Box,
  Button,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Suspense, useState } from 'react'
import type { HealthPlanProduct, PlanVersion } from '@ehim/contracts'
import { useAuthStore } from '../auth/authStore'
import { AppShell } from '@/app/shell/AppShell'
import { formatINR, formatINRFromPaise } from '@/shared/lib/format'
import { hasAnyRole, PRODUCT_MANAGE_ROLES, SELF_COVERAGE_ROLES } from '@/app/shell/navigation'
import {
  deletePlanVersion,
  fetchPlanVersions,
  fetchProducts,
  transitionPlanVersionStatus,
} from './api'
import { lazyNamed } from '@/shared/lib/lazyNamed'
import { AsyncState, RecordRow, SectionCard, StatusChip } from '@/shared/components/ui'
import { useToast } from '@/shared/components/toastContext'

const DISPLAY_FONT = '"Sora", Inter, sans-serif'

// Authoring dialogs carry the full zod schemas + field arrays; they load only
// when an underwriter actually opens them.
const ProductFormDialog = lazyNamed<{ onClose: () => void; onCreated: (product: { id: string }) => void }>(
  () => import('./ProductFormDialog'),
  'ProductFormDialog',
)
const VersionFormDialog = lazyNamed<{
  productId: string
  productSumInsured: number
  onClose: () => void
  onCreated: () => void
}>(
  () => import('./VersionFormDialog'),
  'VersionFormDialog',
)

const CARD_SX = {
  border: '1px solid #eef1f6',
  borderRadius: '16px',
  bgcolor: '#ffffff',
  transition: 'border-color 0.16s ease, box-shadow 0.16s ease',
} as const

const SCROLL_SX = {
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

function MemberProductCard({
  product,
  selected,
  onSelect,
}: {
  product: HealthPlanProduct
  selected: boolean
  onSelect: () => void
}) {
  return (
    <Box
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onSelect()
        }
      }}
      sx={{
        ...CARD_SX,
        cursor: 'pointer',
        p: { xs: 2, sm: 2.25 },
        borderColor: selected ? '#2f4ecb' : '#eef1f6',
        boxShadow: selected ? '0 0 0 3px rgba(47,78,203,0.12)' : 'none',
        '&:hover': { borderColor: selected ? '#2f4ecb' : '#c7d2fe', boxShadow: '0 10px 24px -20px rgba(16,24,40,0.25)' },
      }}
    >
      <Stack direction="row" spacing={1} sx={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography
            sx={{
              fontFamily: DISPLAY_FONT,
              fontWeight: 700,
              fontSize: '0.98rem',
              color: '#101828',
              letterSpacing: '-0.01em',
            }}
          >
            {product.name}
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.4 }}>
            {product.code} ·{' '}
            {product.coverageType === 'FAMILY_FLOATER' ? 'Family floater' : 'Individual'} cover
          </Typography>
        </Box>
        <StatusChip status={product.status} />
      </Stack>
      <Stack
        direction="row"
        spacing={1.5}
        sx={{
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          mt: 1.75,
          pt: 1.5,
          borderTop: '1px solid #f1f5f9',
        }}
      >
        <Box>
          <Typography
            sx={{
              fontSize: '0.62rem',
              fontWeight: 700,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: '#98a2b3',
            }}
          >
            Sum insured
          </Typography>
          <Typography
            sx={{
              fontFamily: DISPLAY_FONT,
              fontWeight: 800,
              fontSize: '1.15rem',
              color: '#101828',
              fontVariantNumeric: 'tabular-nums',
              lineHeight: 1.2,
            }}
          >
            {formatINR(product.sumInsured)}
          </Typography>
        </Box>
        <Button
          size="small"
          variant={selected ? 'contained' : 'outlined'}
          onClick={(event) => {
            event.stopPropagation()
            onSelect()
          }}
        >
          {selected ? 'Selected' : 'View plans'}
        </Button>
      </Stack>
    </Box>
  )
}

function MemberVersionCard({ version }: { version: PlanVersion }) {
  const facts: { label: string; value: string }[] = [
    { label: 'Effective from', value: version.effectiveFrom },
    { label: 'Copay', value: `${version.benefitRules.copayPercent}%` },
    { label: 'Waiting period', value: `${version.eligibilityRules.waitingPeriodDays} days` },
    {
      label: 'Entry age',
      value: `${version.eligibilityRules.minEntryAge}–${version.eligibilityRules.maxEntryAge} yrs`,
    },
    {
      label: 'Base premium',
      value: `${formatINRFromPaise(version.premiumRules.basePremiumPaise)} + ${version.premiumRules.gstBps / 100}% GST`,
    },
  ]
  if (version.premiumRules.familyFloaterDiscountBps > 0) {
    facts.push({
      label: 'Floater discount',
      value: `${version.premiumRules.familyFloaterDiscountBps / 100}%`,
    })
  }
  if (version.premiumRules.ageBandLoadings.length > 0) {
    facts.push({
      label: 'Age bands',
      value: `${version.premiumRules.ageBandLoadings.length} loading band(s)`,
    })
  }
  return (
    <Box sx={{ ...CARD_SX, p: { xs: 2, sm: 2.25 }, height: '100%' }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <Typography
          sx={{
            fontFamily: DISPLAY_FONT,
            fontWeight: 700,
            fontSize: '0.92rem',
            color: '#101828',
          }}
        >
          Version {version.version}
        </Typography>
        <StatusChip status={version.status} />
      </Stack>
      <Box
        sx={{
          mt: 1.5,
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
          columnGap: 3,
          rowGap: 1,
        }}
      >
        {facts.map((fact) => (
          <Stack
            key={fact.label}
            direction="row"
            sx={{ justifyContent: 'space-between', alignItems: 'baseline', gap: 1.5 }}
          >
            <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.74rem', flexShrink: 0 }}>
              {fact.label}
            </Typography>
            <Typography
              variant="body2"
              sx={{ fontWeight: 600, color: '#344054', fontSize: '0.8rem', textAlign: 'right' }}
            >
              {fact.value}
            </Typography>
          </Stack>
        ))}
      </Box>
    </Box>
  )
}

function StaffVersionCard({
  version,
  busy,
  onActivate,
  onRetire,
  onDelete,
}: {
  version: PlanVersion
  busy: boolean
  onActivate: () => void
  onRetire: () => void
  onDelete: () => void
}) {
  const facts: { label: string; value: string }[] = [
    { label: 'Effective from', value: version.effectiveFrom },
    { label: 'Copay', value: `${version.benefitRules.copayPercent}%` },
    { label: 'Waiting period', value: `${version.eligibilityRules.waitingPeriodDays} days` },
    {
      label: 'Entry age',
      value: `${version.eligibilityRules.minEntryAge}–${version.eligibilityRules.maxEntryAge} yrs`,
    },
    {
      label: 'Base premium',
      value: `${formatINRFromPaise(version.premiumRules.basePremiumPaise)} + ${version.premiumRules.gstBps / 100}% GST`,
    },
  ]
  if (version.premiumRules.familyFloaterDiscountBps > 0) {
    facts.push({
      label: 'Floater discount',
      value: `${version.premiumRules.familyFloaterDiscountBps / 100}%`,
    })
  }
  if (version.premiumRules.ageBandLoadings.length > 0) {
    facts.push({
      label: 'Age bands',
      value: `${version.premiumRules.ageBandLoadings.length} loading band(s)`,
    })
  }
  if (version.premiumRules.dependentLoadings.length > 0) {
    facts.push({
      label: 'Dependent loadings',
      value: `${version.premiumRules.dependentLoadings.length} band(s)`,
    })
  }
  return (
    <Box sx={{ ...CARD_SX, p: { xs: 2, sm: 2.25 } }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <Typography
          sx={{
            fontFamily: DISPLAY_FONT,
            fontWeight: 700,
            fontSize: '0.92rem',
            color: '#101828',
          }}
        >
          Version {version.version}
        </Typography>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <StatusChip status={version.status} />
          {version.status === 'DRAFT' && (
            <>
              <Button size="small" variant="contained" disabled={busy} onClick={onActivate}>
                Activate
              </Button>
              <Button size="small" color="error" variant="outlined" disabled={busy} onClick={onDelete}>
                Delete
              </Button>
            </>
          )}
          {version.status === 'ACTIVE' && (
            <Button size="small" variant="outlined" disabled={busy} onClick={onRetire}>
              Retire
            </Button>
          )}
        </Stack>
      </Stack>
      <Box
        sx={{
          mt: 1.5,
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
          columnGap: 3,
          rowGap: 1,
        }}
      >
        {facts.map((fact) => (
          <Stack
            key={fact.label}
            direction="row"
            sx={{ justifyContent: 'space-between', alignItems: 'baseline', gap: 1.5 }}
          >
            <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.74rem', flexShrink: 0 }}>
              {fact.label}
            </Typography>
            <Typography
              variant="body2"
              sx={{ fontWeight: 600, color: '#344054', fontSize: '0.8rem', textAlign: 'right' }}
            >
              {fact.value}
            </Typography>
          </Stack>
        ))}
      </Box>
    </Box>
  )
}

export function ProductsPage() {
  const queryClient = useQueryClient()
  const toast = useToast()
  const principal = useAuthStore((state) => state.principal)
  const isSelfRole = hasAnyRole(principal, SELF_COVERAGE_ROLES)
  const isProviderStaffRole = hasAnyRole(principal, ['PROVIDER_STAFF'])
  const isAgentRole =
    hasAnyRole(principal, ['AGENT']) && !hasAnyRole(principal, ['PLATFORM_ADMIN'])
  // Members, agents, and care providers browse the catalogue read-only;
  // underwriters and admins get the authoring master-detail workspace.
  const isBrowseRole = isSelfRole || isProviderStaffRole || isAgentRole
  const canManageCatalogue = hasAnyRole(principal, PRODUCT_MANAGE_ROLES)

  const [statusFilter, setStatusFilter] = useState<'DRAFT' | 'ACTIVE' | 'RETIRED' | 'ALL'>(
    canManageCatalogue ? 'ALL' : 'ACTIVE',
  )
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null)
  const [productDialogOpen, setProductDialogOpen] = useState(false)
  const [versionDialogOpen, setVersionDialogOpen] = useState(false)

  const productsQuery = useQuery({
    queryKey: ['products', statusFilter],
    queryFn: () => fetchProducts(statusFilter),
  })

  const versionsQuery = useQuery({
    queryKey: ['products', selectedProductId, 'versions', canManageCatalogue ? 'all' : 'active'],
    queryFn: () => fetchPlanVersions(selectedProductId as string, canManageCatalogue ? 'ALL' : 'ACTIVE'),
    enabled: Boolean(selectedProductId),
  })

  const statusTransitionMutation = useMutation({
    mutationFn: (input: { productId: string; versionId: string; status: 'ACTIVE' | 'RETIRED' }) =>
      transitionPlanVersionStatus(input.productId, input.versionId, input.status),
    onSuccess: () => {
      toast.success('Version status updated.')
      void queryClient.invalidateQueries({ queryKey: ['products', selectedProductId, 'versions'] })
    },
    onError: (error) => toast.error((error as Error).message),
  })

  const deleteDraftMutation = useMutation({
    mutationFn: (input: { productId: string; versionId: string }) =>
      deletePlanVersion(input.productId, input.versionId),
    onSuccess: () => {
      toast.success('Draft version deleted.')
      void queryClient.invalidateQueries({ queryKey: ['products', selectedProductId, 'versions'] })
    },
    onError: (error) => toast.error((error as Error).message),
  })

  const products = (productsQuery.data ?? []).filter((product) => {
    const q = searchTerm.trim().toLowerCase()
    if (!q) return true
    return product.name.toLowerCase().includes(q) || product.code.toLowerCase().includes(q)
  })

  const versions = versionsQuery.data ?? []
  const selectedProduct = (productsQuery.data ?? []).find((p) => p.id === selectedProductId)

  const filterBar = (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 2 }}>
      <TextField
        size="small"
        label="Search plans"
        placeholder="Name or code..."
        value={searchTerm}
        onChange={(event) => setSearchTerm(event.target.value)}
        fullWidth
      />
      {canManageCatalogue && (
        <>
          <FormControl size="small" sx={{ minWidth: 140 }}>
            <InputLabel id="product-status-filter-label">Status</InputLabel>
            <Select
              labelId="product-status-filter-label"
              label="Status"
              value={statusFilter}
              onChange={(event) =>
                setStatusFilter(event.target.value as 'DRAFT' | 'ACTIVE' | 'RETIRED' | 'ALL')
              }
            >
              <MenuItem value="ALL">All</MenuItem>
              <MenuItem value="ACTIVE">Active</MenuItem>
              <MenuItem value="DRAFT">Draft</MenuItem>
              <MenuItem value="RETIRED">Retired</MenuItem>
            </Select>
          </FormControl>
          <Button
            variant="contained"
            onClick={() => setProductDialogOpen(true)}
            sx={{ flexShrink: 0 }}
          >
            New health plan
          </Button>
        </>
      )}
    </Stack>
  )

  return (
    <AppShell>
      {isBrowseRole ? (
        <>
        <Box sx={{ pt: { xs: 2, md: 3 } }}>{filterBar}</Box>
        <Grid container spacing={3}>
          <Grid size={{ xs: 12, md: 6, lg: 5 }}>
            <SectionCard title="Health plans" subtitle="Select a plan to see its available versions.">
              <AsyncState
                isPending={productsQuery.isPending}
                isError={productsQuery.isError}
                error={productsQuery.error}
                isEmpty={products.length === 0}
                emptyTitle="No health plans match your search"
                emptyDescription="Try a different search term."
              >
                <Box sx={SCROLL_SX}>
                  <Stack spacing={1.5}>
                    {products.map((product) => (
                      <MemberProductCard
                        key={product.id}
                        product={product}
                        selected={selectedProductId === product.id}
                        onSelect={() =>
                          setSelectedProductId((current) =>
                            current === product.id ? null : product.id,
                          )
                        }
                      />
                    ))}
                  </Stack>
                </Box>
              </AsyncState>
            </SectionCard>
          </Grid>

          <Grid size={{ xs: 12, md: 6, lg: 7 }}>
            <SectionCard
              title={selectedProduct ? `${selectedProduct.name} — plan versions` : 'Plan versions'}
              subtitle={
                selectedProduct
                  ? 'Benefit, eligibility, and premium rules for each published version.'
                  : 'Select a health plan to inspect its versioned rules.'
              }
            >
              <AsyncState
                isPending={Boolean(selectedProductId) && versionsQuery.isPending}
                isError={Boolean(selectedProductId) && versionsQuery.isError}
                error={versionsQuery.error}
                isEmpty={
                  Boolean(selectedProductId) &&
                  versionsQuery.data !== undefined &&
                  versions.length === 0
                }
                emptyTitle="No versions available"
                emptyDescription="This product has no published plan versions yet."
              >
                {versions.length > 0 && (
                  <Box sx={SCROLL_SX}>
                    <Grid container spacing={1.5}>
                      {versions.map((version) => (
                        <Grid key={version.id} size={{ xs: 12 }}>
                          <MemberVersionCard version={version} />
                        </Grid>
                      ))}
                    </Grid>
                  </Box>
                )}
              </AsyncState>
            </SectionCard>
          </Grid>
        </Grid>
        </>
      ) : (
        <>
        <Box sx={{ pt: { xs: 2, md: 3 } }}>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            Author products and versioned benefit, eligibility, and premium rules — publish or
            retire plan versions from here.
          </Typography>
          {filterBar}
        </Box>
        <Grid container spacing={3}>
          <Grid size={{ xs: 12, md: 6, lg: 5 }}>
            <SectionCard title="Health plans" subtitle="Search and filter the catalogue.">
              <AsyncState
                isPending={productsQuery.isPending}
                isError={productsQuery.isError}
                error={productsQuery.error}
                isEmpty={products.length === 0}
                emptyTitle="No health plans match your filter"
                emptyDescription="Try a different search term or status filter."
              >
                <Box sx={SCROLL_SX}>
                  <Stack spacing={1.25}>
                    {products.map((product) => (
                      <RecordRow
                        key={product.id}
                        title={product.name}
                        chips={<StatusChip status={product.status} />}
                        subtitle={`${product.code} · ${product.coverageType === 'FAMILY_FLOATER' ? 'Family floater' : 'Individual'} · Sum insured ${formatINR(product.sumInsured)}`}
                        actions={
                          <Button
                            size="small"
                            variant={selectedProductId === product.id ? 'contained' : 'outlined'}
                            onClick={() => setSelectedProductId(product.id)}
                          >
                            Versions
                          </Button>
                        }
                        sx={
                          selectedProductId === product.id
                            ? { borderColor: '#2f4ecb', boxShadow: '0 0 0 3px rgba(47,78,203,0.12)' }
                            : undefined
                        }
                      />
                    ))}
                  </Stack>
                </Box>
              </AsyncState>
            </SectionCard>
          </Grid>

          <Grid size={{ xs: 12, md: 6, lg: 7 }}>
            <SectionCard
              title={selectedProduct ? `${selectedProduct.name} — plan versions` : 'Plan versions & rules'}
              subtitle={selectedProduct ? undefined : 'Select a product to inspect its versioned benefit, eligibility, and premium rules.'}
              actions={
                canManageCatalogue && selectedProductId ? (
                  <Button size="small" variant="outlined" onClick={() => setVersionDialogOpen(true)}>
                    New draft version
                  </Button>
                ) : undefined
              }
            >
              <AsyncState
                isPending={Boolean(selectedProductId) && versionsQuery.isPending}
                isError={Boolean(selectedProductId) && versionsQuery.isError}
                error={versionsQuery.error}
                isEmpty={Boolean(selectedProductId) && versionsQuery.data !== undefined && versions.length === 0}
                emptyTitle="No versions available"
                emptyDescription="This product has no plan versions yet."
              >
              {versions.length > 0 && (
                <Box sx={SCROLL_SX}>
                  <Stack spacing={1.5}>
                    {versions.map((version) => (
                      <StaffVersionCard
                        key={version.id}
                        version={version}
                        busy={statusTransitionMutation.isPending || deleteDraftMutation.isPending}
                        onActivate={() =>
                          statusTransitionMutation.mutate({
                            productId: version.productId,
                            versionId: version.id,
                            status: 'ACTIVE',
                          })
                        }
                        onRetire={() =>
                          statusTransitionMutation.mutate({
                            productId: version.productId,
                            versionId: version.id,
                            status: 'RETIRED',
                          })
                        }
                        onDelete={() =>
                          deleteDraftMutation.mutate({
                            productId: version.productId,
                            versionId: version.id,
                          })
                        }
                      />
                    ))}
                  </Stack>
                </Box>
              )}
              </AsyncState>
            </SectionCard>
          </Grid>
        </Grid>
        </>
      )}

      {productDialogOpen && (
        <Suspense fallback={null}>
          <ProductFormDialog
            onClose={() => setProductDialogOpen(false)}
            onCreated={(product) => {
              setSelectedProductId(product.id)
              setProductDialogOpen(false)
            }}
          />
        </Suspense>
      )}
      {versionDialogOpen && selectedProductId && (
        <Suspense fallback={null}>
          <VersionFormDialog
            productId={selectedProductId}
            productSumInsured={selectedProduct?.sumInsured ?? 500000}
            onClose={() => setVersionDialogOpen(false)}
            onCreated={() => setVersionDialogOpen(false)}
          />
        </Suspense>
      )}
    </AppShell>
  )
}
