import {
  Alert,
  Box,
  Button,
  CircularProgress,
  InputAdornment,
  Link as MuiLink,
  Stack,
  TextField,
} from '@mui/material'
import EmailOutlinedIcon from '@mui/icons-material/EmailOutlined'
import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, Navigate } from 'react-router'
import { z } from 'zod'
import { AuthLayout } from './AuthLayout'
import { requestPasswordReset } from './api'
import { useAuthStore } from './authStore'

const forgotPasswordSchema = z.object({
  email: z.email('Enter a valid email address'),
})

type ForgotPasswordFormValues = z.infer<typeof forgotPasswordSchema>

export function ForgotPasswordPage() {
  const principal = useAuthStore((state) => state.principal)
  const isHydrating = useAuthStore((state) => state.isHydrating)

  const [error, setError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: { email: '' },
  })

  if (isHydrating) {
    return null
  }

  if (principal) {
    return <Navigate to="/" replace />
  }

  async function onSubmit(values: ForgotPasswordFormValues) {
    setError(null)
    try {
      await requestPasswordReset(values.email.trim())
      setSubmitted(true)
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <AuthLayout
      title="Reset your password"
      subtitle="Enter your account email and we'll send you a secure reset link."
      footer={
        <>
          Remembered it?{' '}
          <MuiLink
            component={Link}
            to="/login"
            sx={{ fontWeight: 700, color: '#2f4ecb', textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}
          >
            Back to sign in
          </MuiLink>
        </>
      }
    >
      {error && (
        <Alert
          severity="error"
          sx={{
            mb: 3,
            borderRadius: '12px',
            fontSize: '0.85rem',
            bgcolor: '#fef2f2',
            color: '#991b1b',
            border: '1px solid #fecaca',
            '& .MuiAlert-icon': {
              color: '#ef4444',
            },
          }}
        >
          {error}
        </Alert>
      )}

      {submitted ? (
        <Alert
          severity="success"
          sx={{
            borderRadius: '12px',
            fontSize: '0.85rem',
            bgcolor: '#f0fdf4',
            color: '#166534',
            border: '1px solid #bbf7d0',
            '& .MuiAlert-icon': {
              color: '#22c55e',
            },
          }}
        >
          If an account exists for that email, a password reset link is on its way. Check your inbox and
          spam folder.
        </Alert>
      ) : (
        <Box component="form" onSubmit={handleSubmit(onSubmit)} noValidate>
          <Stack spacing={2}>
            <TextField
              label="Email Address"
              type="email"
              autoComplete="email"
              placeholder="name@company.com"
              fullWidth
              required
              {...register('email')}
              error={Boolean(errors.email)}
              helperText={errors.email?.message}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <EmailOutlinedIcon sx={{ color: '#64748b', fontSize: 20 }} />
                    </InputAdornment>
                  ),
                },
              }}
            />

            <Button
              type="submit"
              variant="contained"
              size="large"
              fullWidth
              disabled={isSubmitting}
              sx={{
                py: 1.4,
                fontWeight: 700,
                fontSize: '0.95rem',
                borderRadius: '12px',
                background: 'linear-gradient(135deg, #2f4ecb 0%, #0f766e 100%)',
                boxShadow: '0 4px 14px -3px rgba(47, 78, 203, 0.35)',
                mt: 1,
                '&:hover': {
                  background: 'linear-gradient(135deg, #243db8 0%, #115e59 100%)',
                  boxShadow: '0 6px 20px -4px rgba(47, 78, 203, 0.45)',
                },
              }}
            >
              {isSubmitting ? (
                <CircularProgress size={22} color="inherit" />
              ) : (
                'Send Reset Link'
              )}
            </Button>
          </Stack>
        </Box>
      )}
    </AuthLayout>
  )
}
