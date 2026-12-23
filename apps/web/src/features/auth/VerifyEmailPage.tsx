import { Link as MuiLink, Typography } from '@mui/material'
import { Link, Navigate, useNavigate } from 'react-router'
import { AuthLayout } from './AuthLayout'
import { VerifyEmailAside } from './VerifyEmailAside'
import { VerifyEmailForm } from './VerifyEmailForm'
import { useAuthStore } from './authStore'

export function VerifyEmailPage() {
  const navigate = useNavigate()
  const principal = useAuthStore((state) => state.principal)
  const isHydrating = useAuthStore((state) => state.isHydrating)

  if (isHydrating) return null
  if (!principal) return <Navigate to="/login" replace />

  return (
    <AuthLayout
      brand={<VerifyEmailAside />}
      formMaxWidth={540}
      title="Verify your email"
      subtitle={`We sent a 6-digit verification code to ${principal.email ?? 'your email address'}. Enter it to continue your registration.`}
      footer={
        <>
          Wrong email?{' '}
          <MuiLink
            component={Link}
            to="/login"
            sx={{ fontWeight: 700, color: '#2f4ecb', textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}
          >
            Sign in
          </MuiLink>
        </>
      }
    >
      <VerifyEmailForm onVerified={() => navigate('/profile', { replace: true })} />
      <Typography variant="body2" color="text.secondary" align="center" sx={{ mt: 2 }}>
        <MuiLink
          component={Link}
          to="/profile"
          sx={{ fontWeight: 700, color: '#2f4ecb', textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}
        >
          Skip for now — I&apos;ll verify later
        </MuiLink>
      </Typography>
    </AuthLayout>
  )
}
