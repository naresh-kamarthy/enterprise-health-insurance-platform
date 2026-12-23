import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Link as MuiLink,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { fetchMe, resendEmailVerification, verifyEmail } from './api'

const verifySchema = z.object({
  code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code from your email'),
})

type VerifyFormValues = z.infer<typeof verifySchema>

export function VerifyEmailForm({ onVerified }: { onVerified: () => void }) {
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [resending, setResending] = useState(false)

  const {
    register: registerField,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<VerifyFormValues>({
    resolver: zodResolver(verifySchema),
    defaultValues: { code: '' },
  })

  async function onVerify(values: VerifyFormValues) {
    setError(null)
    setNotice(null)
    try {
      await verifyEmail(values.code)
      onVerified()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  async function onResend() {
    setError(null)
    setNotice(null)
    setResending(true)
    try {
      const me = await fetchMe()
      if (me.emailVerified) {
        onVerified()
        return
      }
      await resendEmailVerification()
      setNotice('If your email is not yet verified, a new code has been sent.')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setResending(false)
    }
  }

  return (
    <>
      {error && (
        <Alert severity="error" sx={{ mb: 2, borderRadius: '12px', fontSize: '0.85rem' }}>
          {error}
        </Alert>
      )}
      {notice && (
        <Alert severity="info" sx={{ mb: 2, borderRadius: '12px', fontSize: '0.85rem' }}>
          {notice}
        </Alert>
      )}

      <Box component="form" onSubmit={handleSubmit(onVerify)} noValidate>
        <Stack spacing={1.5}>
          <TextField
            size="small"
            label="Verification code"
            placeholder="123456"
            fullWidth
            required
            slotProps={{
              htmlInput: { inputMode: 'numeric', maxLength: 6, autoComplete: 'one-time-code' },
            }}
            {...registerField('code')}
            error={Boolean(errors.code)}
            helperText={errors.code?.message}
          />
          <Button
            type="submit"
            variant="contained"
            size="large"
            fullWidth
            disabled={isSubmitting}
            sx={{
              py: 1.2,
              fontWeight: 700,
              fontSize: '0.95rem',
              borderRadius: '12px',
              background: 'linear-gradient(135deg, #2f4ecb 0%, #0f766e 100%)',
              mt: 0.5,
            }}
          >
            {isSubmitting ? <CircularProgress size={22} color="inherit" /> : 'Verify email'}
          </Button>
          <Typography variant="body2" color="text.secondary" align="center">
            Didn&apos;t get the code?{' '}
            <MuiLink
              component="button"
              type="button"
              onClick={() => void onResend()}
              disabled={resending}
              sx={{ fontWeight: 700, color: '#2f4ecb', textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}
            >
              {resending ? 'Sending…' : 'Resend code'}
            </MuiLink>
          </Typography>
        </Stack>
      </Box>
    </>
  )
}
