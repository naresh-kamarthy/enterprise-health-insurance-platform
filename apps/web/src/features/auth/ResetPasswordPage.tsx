import {
  Alert,
  Box,
  Button,
  CircularProgress,
  IconButton,
  InputAdornment,
  Link as MuiLink,
  Stack,
  TextField,
} from '@mui/material'
import LockOutlinedIcon from '@mui/icons-material/LockOutlined'
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined'
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined'
import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, Navigate, useSearchParams } from 'react-router'
import { z } from 'zod'
import { AuthLayout } from './AuthLayout'
import { resetPassword } from './api'
import { useAuthStore } from './authStore'

const resetPasswordSchema = z
  .object({
    password: z.string().min(8, 'Password must be at least 8 characters').max(128, 'Password is too long'),
    confirmPassword: z.string().min(1, 'Please confirm your password'),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  })

type ResetPasswordFormValues = z.infer<typeof resetPasswordSchema>

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') ?? ''
  const isInvite = searchParams.get('invite') === '1'

  const principal = useAuthStore((state) => state.principal)
  const isHydrating = useAuthStore((state) => state.isHydrating)

  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [succeeded, setSucceeded] = useState(false)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(resetPasswordSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: { password: '', confirmPassword: '' },
  })

  if (isHydrating) {
    return null
  }

  if (principal) {
    return <Navigate to="/" replace />
  }

  async function onSubmit(values: ResetPasswordFormValues) {
    setError(null)
    try {
      await resetPassword(token, values.password)
      setSucceeded(true)
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const passwordField = (
    name: 'password' | 'confirmPassword',
    label: string,
    placeholder: string,
    show: boolean,
    toggle: () => void,
  ) => (
    <TextField
      label={label}
      type={show ? 'text' : 'password'}
      autoComplete="new-password"
      placeholder={placeholder}
      fullWidth
      required
      {...register(name)}
      error={Boolean(errors[name])}
      helperText={errors[name]?.message}
      slotProps={{
        input: {
          startAdornment: (
            <InputAdornment position="start">
              <LockOutlinedIcon sx={{ color: '#64748b', fontSize: 20 }} />
            </InputAdornment>
          ),
          endAdornment: (
            <InputAdornment position="end">
              <IconButton
                onClick={toggle}
                edge="end"
                size="small"
                aria-label="toggle password visibility"
              >
                {show ? (
                  <VisibilityOffOutlinedIcon sx={{ fontSize: 18, color: '#64748b' }} />
                ) : (
                  <VisibilityOutlinedIcon sx={{ fontSize: 18, color: '#64748b' }} />
                )}
              </IconButton>
            </InputAdornment>
          ),
        },
      }}
    />
  )

  return (
    <AuthLayout
      title={isInvite ? 'Welcome to CareShield' : 'Choose a new password'}
      subtitle={
        isInvite
          ? 'Your account is ready. Set a password below to activate it and sign in.'
          : 'Set a new password for your CareShield account.'
      }
      footer={
        <>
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
      {!token && (
        <Alert
          severity="error"
          sx={{
            borderRadius: '12px',
            fontSize: '0.85rem',
            bgcolor: '#fef2f2',
            color: '#991b1b',
            border: '1px solid #fecaca',
            '& .MuiAlert-icon': { color: '#ef4444' },
          }}
        >
          This reset link is missing its token. Request a new password reset from the sign-in page.
        </Alert>
      )}

      {error && (
        <Alert
          severity="error"
          sx={{
            mb: 3,
            mt: token ? 0 : 2,
            borderRadius: '12px',
            fontSize: '0.85rem',
            bgcolor: '#fef2f2',
            color: '#991b1b',
            border: '1px solid #fecaca',
            '& .MuiAlert-icon': { color: '#ef4444' },
          }}
        >
          {error}
        </Alert>
      )}

      {succeeded ? (
        <Alert
          severity="success"
          sx={{
            borderRadius: '12px',
            fontSize: '0.85rem',
            bgcolor: '#f0fdf4',
            color: '#166534',
            border: '1px solid #bbf7d0',
            '& .MuiAlert-icon': { color: '#22c55e' },
          }}
        >
          {isInvite
            ? 'Your account is now active. Sign in with your new password to get started.'
            : 'Your password has been updated. All existing sessions were signed out — sign in with your new password.'}
        </Alert>
      ) : (
        <Box component="form" onSubmit={handleSubmit(onSubmit)} noValidate>
          <Stack spacing={2}>
            {passwordField('password', 'New Password', 'Minimum 8 characters', showPassword, () =>
              setShowPassword((prev) => !prev),
            )}
            {passwordField(
              'confirmPassword',
              'Confirm New Password',
              'Re-enter new password',
              showConfirmPassword,
              () => setShowConfirmPassword((prev) => !prev),
            )}

            <Button
              type="submit"
              variant="contained"
              size="large"
              fullWidth
              disabled={isSubmitting || !token}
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
              {isSubmitting ? <CircularProgress size={22} color="inherit" /> : isInvite ? 'Activate Account' : 'Update Password'}
            </Button>
          </Stack>
        </Box>
      )}
    </AuthLayout>
  )
}
