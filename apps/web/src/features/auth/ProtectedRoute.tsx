import { Alert, Box, Button, Card, CardContent, Chip, Stack, Typography } from '@mui/material'
import type { PlatformRole } from '@ehim/contracts'
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router'
import { AppShell } from '@/app/shell/AppShell'
import { hasAnyRole } from '@/app/shell/navigation'
import { useAuthStore } from './authStore'

const PENDING_ALLOWED_PATHS = ['/profile', '/verify-email']

export function ProtectedRoute({ allowedRoles }: { allowedRoles?: readonly PlatformRole[] }) {
  const navigate = useNavigate()
  const location = useLocation()
  const principal = useAuthStore((state) => state.principal)
  const isHydrating = useAuthStore((state) => state.isHydrating)

  if (isHydrating) {
    return null
  }

  if (!principal) {
    return <Navigate to="/login" replace />
  }

  const accountPending =
    principal.accountStatus === 'PENDING' || principal.accountStatus === 'REJECTED'

  const pendingAllowed =
    PENDING_ALLOWED_PATHS.includes(location.pathname) ||
    (principal.accountStatus === 'PENDING' && location.pathname === '/quotes')

  if (accountPending && !pendingAllowed) {
    return <Navigate to="/profile" replace />
  }

  if (allowedRoles && !hasAnyRole(principal, allowedRoles)) {
    return (
      <AppShell
        title="Access restricted"
        subtitle="Your assigned platform role does not have permission for this workflow."
      >
        <Card variant="outlined" className="max-w-2xl">
          <CardContent>
            <Stack spacing={2}>
              <Alert severity="warning">
                Zero-Trust RBAC denied access to this route. Only authorized roles can open this section.
              </Alert>
              <Box>
                <Typography variant="body2" color="text.secondary" gutterBottom>
                  Signed-in roles:
                </Typography>
                <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
                  {principal.roles.map((role) => (
                    <Chip key={role} label={role} size="small" />
                  ))}
                </Stack>
              </Box>
              <Box>
                <Button variant="contained" onClick={() => navigate('/', { replace: true })}>
                  Return to dashboard
                </Button>
              </Box>
            </Stack>
          </CardContent>
        </Card>
      </AppShell>
    )
  }

  return <Outlet />
}
