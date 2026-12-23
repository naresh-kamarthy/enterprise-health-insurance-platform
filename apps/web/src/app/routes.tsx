import { Box, Button, CircularProgress, Stack, Typography } from '@mui/material'
import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import { Link, Route, Routes } from 'react-router'
import { ProtectedRoute } from '@/features/auth/ProtectedRoute'
import {
  ADMIN_USER_ROLES,
  AGENT_ROLES,
  AUDIT_ROLES,
  COVERAGE_ROLES,
  CLAIM_INTAKE_ROLES,
  FINANCE_ROLES,
  INVESTIGATION_VIEW_ROLES,
  PAYMENT_ROLES,
  PRODUCT_BROWSE_ROLES,
  PROVIDER_BROWSE_ROLES,
  QUOTE_ROLES,
  SELF_COVERAGE_ROLES,
  UNDERWRITING_ROLES,
  WORKFLOW_VIEW_ROLES,
} from './shell/navigation'

/**
 * Every route page is a separate async chunk. Named exports are mapped to a
 * default export here so `React.lazy` can consume them without per-page
 * `.then()` boilerplate.
 */
function lazyPage<T extends ComponentType>(
  importer: () => Promise<unknown>,
  exportName: string,
): LazyExoticComponent<T> {
  return lazy(async () => ({
    default: ((await importer()) as Record<string, T>)[exportName],
  }))
}

const LoginPage = lazyPage(() => import('@/features/auth/LoginPage'), 'LoginPage')
const DashboardPage = lazyPage(() => import('@/features/dashboard/DashboardPage'), 'DashboardPage')
const MemberProfilePage = lazyPage(
  () => import('@/features/members/MemberProfilePage'),
  'MemberProfilePage',
)
const QuotePage = lazyPage(() => import('@/features/quotes/QuotePage'), 'QuotePage')
const CoveragePage = lazyPage(() => import('@/features/coverage/CoveragePage'), 'CoveragePage')
const ClaimsPage = lazyPage(() => import('@/features/claims/ClaimsPage'), 'ClaimsPage')
const ProductsPage = lazyPage(() => import('@/features/products/ProductsPage'), 'ProductsPage')
const ProvidersPage = lazyPage(() => import('@/features/providers/ProvidersPage'), 'ProvidersPage')
const AuditEventsPage = lazyPage(() => import('@/features/admin/AuditEventsPage'), 'AuditEventsPage')
const FinancePage = lazyPage(() => import('@/features/finance/FinancePage'), 'FinancePage')
const InvestigationsPage = lazyPage(
  () => import('@/features/investigations/InvestigationsPage'),
  'InvestigationsPage',
)
const WorkflowsPage = lazyPage(() => import('@/features/workflows/WorkflowsPage'), 'WorkflowsPage')
const UnderwritingPage = lazyPage(
  () => import('@/features/underwriting/UnderwritingPage'),
  'UnderwritingPage',
)
const AgentsPage = lazyPage(() => import('@/features/agents/AgentsPage'), 'AgentsPage')
const PaymentsPage = lazyPage(() => import('@/features/payments/PaymentsPage'), 'PaymentsPage')
const SecurityPage = lazyPage(() => import('@/features/auth/SecurityPage'), 'SecurityPage')
const RegisterPage = lazyPage(() => import('@/features/auth/RegisterPage'), 'RegisterPage')
const VerifyEmailPage = lazyPage(() => import('@/features/auth/VerifyEmailPage'), 'VerifyEmailPage')
const ForgotPasswordPage = lazyPage(
  () => import('@/features/auth/ForgotPasswordPage'),
  'ForgotPasswordPage',
)
const ResetPasswordPage = lazyPage(
  () => import('@/features/auth/ResetPasswordPage'),
  'ResetPasswordPage',
)
const AdminUsersPage = lazyPage(() => import('@/features/admin/AdminUsersPage'), 'AdminUsersPage')

export function RouteLoadingFallback() {
  return (
    <Box
      role="status"
      aria-label="Loading view"
      sx={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
    >
      <Stack spacing={2} sx={{ alignItems: 'center' }}>
        <CircularProgress size={32} />
        <Typography variant="body2" color="text.secondary">
          Loading CareShield workspace…
        </Typography>
      </Stack>
    </Box>
  )
}

const DISPLAY_FONT = '"Sora", Inter, sans-serif'

function NotFoundPage() {
  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        bgcolor: '#f6f8fb',
        px: 2,
      }}
    >
      <Box sx={{ textAlign: 'center', maxWidth: 520 }}>
        <Typography
          aria-hidden
          sx={{
            fontFamily: DISPLAY_FONT,
            fontWeight: 800,
            fontSize: { xs: '4.5rem', md: '7rem' },
            lineHeight: 1,
            letterSpacing: '-0.04em',
            background: 'linear-gradient(135deg, #2f4ecb 0%, #0f766e 100%)',
            WebkitBackgroundClip: 'text',
            backgroundClip: 'text',
            color: 'transparent',
            userSelect: 'none',
          }}
        >
          404
        </Typography>
        <Typography
          variant="h5"
          component="h1"
          sx={{ fontFamily: DISPLAY_FONT, fontWeight: 700, color: '#101828', mt: 1 }}
        >
          Page not found
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1.25, fontSize: '0.9rem' }}>
          The page you are looking for does not exist or may have been moved. Check the address
          or head back to your workspace.
        </Typography>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={1.5}
          sx={{ justifyContent: 'center', mt: 3.5 }}
        >
          <Button component={Link} to="/" variant="contained">
            Go to dashboard
          </Button>
          <Button variant="outlined" onClick={() => window.history.back()}>
            Go back
          </Button>
        </Stack>
      </Box>
    </Box>
  )
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route element={<ProtectedRoute />}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/account/security" element={<SecurityPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
      </Route>
      <Route element={<ProtectedRoute allowedRoles={SELF_COVERAGE_ROLES} />}>
        <Route path="/profile" element={<MemberProfilePage />} />
      </Route>
      <Route element={<ProtectedRoute allowedRoles={QUOTE_ROLES} />}>
        <Route path="/quotes" element={<QuotePage />} />
      </Route>
      <Route element={<ProtectedRoute allowedRoles={COVERAGE_ROLES} />}>
        <Route path="/coverage" element={<CoveragePage />} />
      </Route>
      <Route element={<ProtectedRoute allowedRoles={CLAIM_INTAKE_ROLES} />}>
        <Route path="/claims" element={<ClaimsPage />} />
      </Route>
      <Route element={<ProtectedRoute allowedRoles={INVESTIGATION_VIEW_ROLES} />}>
        <Route path="/investigations" element={<InvestigationsPage />} />
      </Route>
      <Route element={<ProtectedRoute allowedRoles={WORKFLOW_VIEW_ROLES} />}>
        <Route path="/automations" element={<WorkflowsPage />} />
      </Route>
      <Route element={<ProtectedRoute allowedRoles={UNDERWRITING_ROLES} />}>
        <Route path="/underwriting" element={<UnderwritingPage />} />
      </Route>
      <Route element={<ProtectedRoute allowedRoles={PRODUCT_BROWSE_ROLES} />}>
        <Route path="/products" element={<ProductsPage />} />
      </Route>
      <Route element={<ProtectedRoute allowedRoles={PROVIDER_BROWSE_ROLES} />}>
        <Route path="/providers" element={<ProvidersPage />} />
      </Route>
      <Route element={<ProtectedRoute allowedRoles={FINANCE_ROLES} />}>
        <Route path="/finance" element={<FinancePage />} />
      </Route>
      <Route element={<ProtectedRoute allowedRoles={AGENT_ROLES} />}>
        <Route path="/agents" element={<AgentsPage />} />
      </Route>
      <Route element={<ProtectedRoute allowedRoles={PAYMENT_ROLES} />}>
        <Route path="/payments" element={<PaymentsPage />} />
      </Route>
      <Route element={<ProtectedRoute allowedRoles={AUDIT_ROLES} />}>
        <Route path="/admin/audit" element={<AuditEventsPage />} />
      </Route>
      <Route element={<ProtectedRoute allowedRoles={ADMIN_USER_ROLES} />}>
        <Route path="/admin/users" element={<AdminUsersPage />} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
