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
import EmailOutlinedIcon from '@mui/icons-material/EmailOutlined'
import LockOutlinedIcon from '@mui/icons-material/LockOutlined'
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined'
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined'
import { zodResolver } from '@hookform/resolvers/zod'
import { Suspense, useState, type KeyboardEvent } from 'react'
import { useForm } from 'react-hook-form'
import { Link, Navigate, useNavigate } from 'react-router'
import { z } from 'zod'
import { AuthLayout } from './AuthLayout'
import { login, verifyMfaLogin } from './api'
import { useAuthStore } from './authStore'
import { queryClient } from '@/shared/lib/queryClient'
import { lazyNamed } from '@/shared/lib/lazyNamed'

// MFA verification only renders after a successful password check — keep the
// OTP step out of the login chunk.
const MfaStep = lazyNamed<{
  onVerify: (code: string) => Promise<boolean>
  onBack: () => void
}>(() => import('./MfaStep'), 'MfaStep')

const loginSchema = z.object({
  email: z.email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
})

type LoginFormValues = z.infer<typeof loginSchema>

export function LoginPage() {
  const navigate = useNavigate()
  const setSession = useAuthStore((state) => state.setSession)
  const principal = useAuthStore((state) => state.principal)
  const isHydrating = useAuthStore((state) => state.isHydrating)

  const [showPassword, setShowPassword] = useState(false)
  const [capsLockOn, setCapsLockOn] = useState(false)

  const [mfaToken, setMfaToken] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loginForm = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: { email: '', password: '' },
  })

  const {
    register,
    handleSubmit: handleLoginSubmit,
    formState: { errors: loginErrors, isSubmitting: isLoginSubmitting },
  } = loginForm

  if (isHydrating) {
    return null
  }

  if (principal) {
    return <Navigate to="/" replace />
  }

  async function onLogin(values: LoginFormValues) {
    setError(null)
    try {
      const result = await login(values.email.trim(), values.password)
      if ('mfaRequired' in result) {
        setMfaToken(result.mfaToken)
        return
      }

      queryClient.clear()
      setSession(result)
      navigate('/', { replace: true })
    } catch {
      setError('Unable to sign in. Please verify your email and password, or check gateway connectivity.')
    }
  }

  async function onMfaVerify(code: string): Promise<boolean> {
    /* v8 ignore next -- MfaStep only mounts while mfaToken is set */
    if (!mfaToken) return false
    setError(null)
    try {
      const session = await verifyMfaLogin(mfaToken, code)
      queryClient.clear()
      setSession(session)
      navigate('/', { replace: true })
      return true
    } catch {
      setError('Invalid or expired authenticator code. Please try again.')
      return false
    }
  }

  return (
    <AuthLayout
      eyebrow={mfaToken ? undefined : 'Secure portal'}
      title={mfaToken ? 'Verify multi-factor authentication' : 'Welcome back'}
      subtitle={
        mfaToken
          ? 'Enter the 6-digit authenticator code from your authenticator app to complete sign in.'
          : 'Sign in to your CareShield enterprise portal.'
      }
      footer={
        mfaToken ? undefined : (
          <>
            New to CareShield?{' '}
            <MuiLink
              component={Link}
              to="/register"
              sx={{ fontWeight: 700, color: '#2f4ecb', textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}
            >
              Create a policyholder account
            </MuiLink>
          </>
        )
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

      {mfaToken ? (
        <Suspense fallback={null}>
          <MfaStep
            onVerify={onMfaVerify}
            onBack={() => {
              setMfaToken(null)
              setError(null)
            }}
          />
        </Suspense>
      ) : (
        /* Standard Credentials Login */
        <Box component="form" onSubmit={handleLoginSubmit(onLogin)} noValidate>
          <Stack spacing={2}>
            {/* Email Input */}
            <TextField
              label="Email"
              type="email"
              autoComplete="email"
              placeholder="name@company.com"
              fullWidth
              required
              {...register('email')}
              error={Boolean(loginErrors.email)}
              helperText={loginErrors.email?.message}
              slotProps={{
                htmlInput: { autoFocus: true },
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <EmailOutlinedIcon sx={{ color: '#64748b', fontSize: 20 }} />
                    </InputAdornment>
                  ),
                },
              }}
            />

            {/* Password Input with Visibility Toggle */}
            <TextField
              label="Password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter your password"
              fullWidth
              required
              {...register('password')}
              error={Boolean(loginErrors.password)}
              helperText={
                loginErrors.password?.message ??
                (capsLockOn ? 'Caps Lock is on — check your password.' : undefined)
              }
              slotProps={{
                htmlInput: {
                  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) =>
                    setCapsLockOn(event.getModifierState('CapsLock')),
                  onKeyUp: (event: KeyboardEvent<HTMLInputElement>) =>
                    setCapsLockOn(event.getModifierState('CapsLock')),
                  onBlur: () => setCapsLockOn(false),
                },
                formHelperText: {
                  sx: {
                    color:
                      capsLockOn && !loginErrors.password ? '#b45309' : undefined,
                  },
                },
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <LockOutlinedIcon sx={{ color: '#64748b', fontSize: 20 }} />
                    </InputAdornment>
                  ),
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton
                        onClick={() => setShowPassword(!showPassword)}
                        edge="end"
                        size="small"
                        aria-label="toggle password visibility"
                      >
                        {showPassword ? (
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

            {/* Forgot Password */}
            <Stack
              direction="row"
              sx={{
                justifyContent: 'flex-end',
                alignItems: 'center',
                mt: -0.5,
              }}
            >
              <MuiLink
                component={Link}
                to="/forgot-password"
                sx={{
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  color: '#2f4ecb',
                  textDecoration: 'none',
                  '&:hover': { textDecoration: 'underline' },
                }}
              >
                Forgot password?
              </MuiLink>
            </Stack>

            {/* Submit Button */}
            <Button
              type="submit"
              variant="contained"
              size="large"
              fullWidth
              disabled={isLoginSubmitting}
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
              {isLoginSubmitting ? (
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'center' }}>
                  <CircularProgress size={18} color="inherit" />
                  <span>Signing in…</span>
                </Stack>
              ) : (
                'Sign in'
              )}
            </Button>

          </Stack>
        </Box>
      )}
    </AuthLayout>
  )
}
