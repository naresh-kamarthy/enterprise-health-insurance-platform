import {
  Box,
  Button,
  Chip,
  Stack,
  Typography,
} from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import { lazy, Suspense, useMemo, useState } from 'react'
import type { Coverage, HealthPlanProduct } from '@ehim/contracts'
import { useAuthStore } from '../auth/authStore'
import { AppShell } from '@/app/shell/AppShell'
import { coverageTypeLabel, formatDateIN, formatINR, formatINRFromPaise } from '@/shared/lib/format'
import {
  hasAnyRole,
  RENEW_ROLES,
  SELF_COVERAGE_ROLES,
  STAFF_COVERAGE_ROLES,
} from '@/app/shell/navigation'
import {
  fetchMyCoverages,
  fetchMyEligibility,
} from './api'
import { RenewalNoticesPanel } from './RenewalNoticesPanel'
import { listPayments } from '../payments/api'
import { AsyncState, SectionCard, StatusChip } from '@/shared/components/ui'
import { PolicyAdminPanel } from '@/shared/components/PolicyAdminPanel'
import { lazyNamed } from '@/shared/lib/lazyNamed'
import {
  coverageProductLabel,
  CoverageMembers,
  useProductLookup,
} from './coverageShared'
import { RenewalPanel } from './RenewalPanel'

const DISPLAY_FONT = '"Sora", Inter, sans-serif'

// The staff workspace (member search + eligibility + renewal queue) and the
// payment dialog only render for their respective roles — keep them async.
const StaffCoverageWorkspace = lazyNamed(() => import('./StaffCoverageWorkspace'), 'StaffCoverageWorkspace')
const ProviderCoverageWorkspace = lazyNamed(() => import('./ProviderCoverageWorkspace'), 'ProviderCoverageWorkspace')
const AgentCoverageWorkspace = lazyNamed(() => import('./AgentCoverageWorkspace'), 'AgentCoverageWorkspace')
const PremiumPaymentDialog = lazy(() =>
  import('../payments/PremiumPaymentDialog').then((mod) => ({
    default: mod.PremiumPaymentDialog,
  })),
)

function CoverageCard({
  coverage,
  product,
  payable,
  premiumPaid,
  premiumPending,
  canRenew,
  lookup,
  onPay,
}: {
  coverage: Coverage
  product: HealthPlanProduct | undefined
  payable: boolean
  premiumPaid: boolean
  premiumPending: boolean
  canRenew: boolean
  lookup: (productId: string) => HealthPlanProduct | undefined
  onPay: () => void
}) {
  return (
    <Box
      sx={{
        border: '1px solid #eef1f6',
        borderRadius: '16px',
        bgcolor: '#ffffff',
        p: { xs: 2, sm: 2.5 },
        transition: 'border-color 0.16s ease, box-shadow 0.16s ease',
        '&:hover': { borderColor: '#d7deee', boxShadow: '0 10px 24px -20px rgba(16,24,40,0.25)' },
      }}
    >
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1.5}
        sx={{ justifyContent: 'space-between', alignItems: { sm: 'flex-start' } }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
            <Typography
              sx={{
                fontFamily: DISPLAY_FONT,
                fontWeight: 700,
                fontSize: '1rem',
                color: '#101828',
                letterSpacing: '-0.01em',
              }}
            >
              {coverageProductLabel(coverage, lookup)}
            </Typography>
            <StatusChip status={coverage.status} />
            {premiumPaid ? (
              <Chip size="small" color="success" label="Paid" sx={{ fontWeight: 700 }} />
            ) : premiumPending ? (
              <Chip size="small" color="info" label="Payment pending" sx={{ fontWeight: 700 }} />
            ) : null}
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, fontSize: '0.83rem' }}>
            Plan v{coverage.planVersion} · {coverageTypeLabel(coverage.coverageType)} ·{' '}
            {formatINRFromPaise(coverage.premium.totalPremiumPaise)}/yr
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25 }}>
            {formatDateIN(coverage.coverageStart)} – {formatDateIN(coverage.coverageEnd)}
            {product &&
              ` · Sum insured ${formatINR(product.sumInsured)}${
                product.deductible > 0 ? ` · Deductible ${formatINR(product.deductible)}` : ''
              }`}
          </Typography>
        </Box>
        {payable && !premiumPaid && !premiumPending && (
          <Button
            size="small"
            variant="contained"
            sx={{ flexShrink: 0, alignSelf: { xs: 'flex-start', sm: 'center' } }}
            onClick={onPay}
          >
            Pay premium
          </Button>
        )}
      </Stack>

      <CoverageMembers coverage={coverage} />

      {(payable || canRenew) && (
        <Box sx={{ mt: 1.75, pt: 1.5, borderTop: '1px solid #f1f5f9' }}>
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            spacing={1.5}
            sx={{ alignItems: { md: 'center' }, justifyContent: 'space-between' }}
          >
            <Box sx={{ flex: 1, minWidth: 0 }}>{payable ? <RenewalPanel coverage={coverage} /> : null}</Box>
            {canRenew ? (
              <Box sx={{ flexShrink: 0, '& > *': { mt: 0 } }}>
                <PolicyAdminPanel coverage={coverage} />
              </Box>
            ) : null}
          </Stack>
        </Box>
      )}
    </Box>
  )
}

export function CoveragePage() {
  const principal = useAuthStore((state) => state.principal)
  const isSelfRole = hasAnyRole(principal, SELF_COVERAGE_ROLES)
  const canRenew = hasAnyRole(principal, RENEW_ROLES)
  const isStaffRole = hasAnyRole(principal, STAFF_COVERAGE_ROLES)
  const isProviderStaffRole = hasAnyRole(principal, ['PROVIDER_STAFF'])
  const isAgentRole =
    hasAnyRole(principal, ['AGENT']) && !hasAnyRole(principal, ['PLATFORM_ADMIN'])
  const [payCoverage, setPayCoverage] = useState<Coverage | null>(null)

  const coveragesQuery = useQuery({
    queryKey: ['coverages'],
    queryFn: fetchMyCoverages,
    enabled: isSelfRole,
  })
  const eligibilityQuery = useQuery({
    queryKey: ['coverage', 'eligibility'],
    queryFn: () => fetchMyEligibility(),
    enabled: isSelfRole,
  })
  const paymentsQuery = useQuery({
    queryKey: ['payments', 'mine'],
    queryFn: () => listPayments({ limit: 200 }),
    enabled: isSelfRole,
  })

  const coverages = coveragesQuery.data ?? []
  const { paidCoverageIds, pendingCoverageIds } = useMemo(() => {
    const paid = new Set<string>()
    const pending = new Set<string>()
    for (const payment of paymentsQuery.data ?? []) {
      if (payment.status === 'SUCCEEDED') paid.add(payment.coverageId)
      else if (payment.status === 'PENDING') pending.add(payment.coverageId)
    }
    return { paidCoverageIds: paid, pendingCoverageIds: pending }
  }, [paymentsQuery.data])
  const lookupProduct = useProductLookup()

  return (
    <AppShell>
      <Stack spacing={3} sx={{ pt: { xs: 2, md: 3 } }}>
        {isSelfRole && (
          <>
            <RenewalNoticesPanel />

            <SectionCard
              title="My policies"
              subtitle="Active and historical health plans linked to your profile."
              actions={
                eligibilityQuery.data ? (
                  <Chip
                    size="small"
                    color={eligibilityQuery.data.eligible ? 'success' : 'default'}
                    label={
                      eligibilityQuery.data.eligible
                        ? `Eligible · ${eligibilityQuery.data.coverages.length} active`
                        : 'No active coverage'
                    }
                    sx={{ fontWeight: 700 }}
                  />
                ) : undefined
              }
            >
              <AsyncState
                isPending={coveragesQuery.isPending}
                isError={coveragesQuery.isError}
                error={coveragesQuery.error}
                isEmpty={coverages.length === 0}
                emptyTitle="No coverages yet"
                emptyDescription="Policies you enroll in will appear here with renewal and cancellation controls."
              >
                <Box
                  sx={{
                    maxHeight: 620,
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
                <Stack spacing={1.75}>
                  {coverages.map((coverage) => {
                    const product = lookupProduct(coverage.productId)
                    const payable =
                      canRenew &&
                      (coverage.status === 'ACTIVE' || coverage.status === 'LAPSED')
                    const premiumPaid = payable && paidCoverageIds.has(coverage.id)
                    const premiumPending =
                      payable && !premiumPaid && pendingCoverageIds.has(coverage.id)
                    return (
                      <CoverageCard
                        key={coverage.id}
                        coverage={coverage}
                        product={product}
                        payable={payable}
                        premiumPaid={premiumPaid}
                        premiumPending={premiumPending}
                        canRenew={canRenew}
                        lookup={lookupProduct}
                        onPay={() => setPayCoverage(coverage)}
                      />
                    )
                  })}
                </Stack>
                </Box>
              </AsyncState>
            </SectionCard>
          </>
        )}

        {isProviderStaffRole && (
          <Suspense fallback={null}>
            <ProviderCoverageWorkspace />
          </Suspense>
        )}

        {isAgentRole && (
          <Suspense fallback={null}>
            <AgentCoverageWorkspace />
          </Suspense>
        )}

        {isStaffRole && !isProviderStaffRole && !isAgentRole && (
          <Suspense fallback={null}>
            <StaffCoverageWorkspace />
          </Suspense>
        )}
      </Stack>
      {payCoverage && (
        <Suspense fallback={null}>
          <PremiumPaymentDialog
            coverage={payCoverage}
            planLabel={coverageProductLabel(payCoverage, lookupProduct)}
            open
            onClose={() => setPayCoverage(null)}
          />
        </Suspense>
      )}
    </AppShell>
  )
}
