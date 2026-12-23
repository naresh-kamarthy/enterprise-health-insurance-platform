import {
  Box,
  Button,
  CircularProgress,
  Stack,
  Typography,
} from '@mui/material'
import ShieldOutlinedIcon from '@mui/icons-material/ShieldOutlined'
import ArrowBackOutlinedIcon from '@mui/icons-material/ArrowBackOutlined'
import { useEffect, useRef, useState } from 'react'

const CODE_LENGTH = 6

const boxSx = {
  width: { xs: 44, sm: 52 },
  height: { xs: 56, sm: 64 },
  borderRadius: '14px',
  border: '1.5px solid',
  borderColor: '#cbd5e1',
  backgroundColor: '#ffffff',
  color: '#0f172a',
  fontSize: '1.5rem',
  fontWeight: 800,
  textAlign: 'center',
  outline: 'none',
  caretColor: '#2f4ecb',
  transition: 'border-color 0.15s ease, box-shadow 0.15s ease, transform 0.1s ease',
  '&:focus': {
    borderColor: '#2f4ecb',
    boxShadow: '0 0 0 4px rgba(47, 78, 203, 0.12)',
  },
  '&::placeholder': { color: '#e2e8f0' },
} as const

export function MfaStep({
  onVerify,
  onBack,
}: {
  onVerify: (code: string) => Promise<boolean>
  onBack: () => void
}) {
  const [digits, setDigits] = useState<string[]>(() => Array(CODE_LENGTH).fill(''))
  const [invalid, setInvalid] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const inputRefs = useRef<Array<HTMLInputElement | null>>([])

  const code = digits.join('')
  const complete = code.length === CODE_LENGTH

  useEffect(() => {
    if (complete && !submitting && !invalid) void submit(code)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [complete, code, submitting, invalid])

  function focusBox(index: number) {
    inputRefs.current[Math.max(0, Math.min(CODE_LENGTH - 1, index))]?.focus()
    inputRefs.current[Math.max(0, Math.min(CODE_LENGTH - 1, index))]?.select()
  }

  function handleChange(index: number, raw: string) {
    setInvalid(false)
    const cleaned = raw.replace(/\D/g, '')
    setDigits((prev) => {
      const next = [...prev]
      if (cleaned === '') {
        next[index] = ''
        return next
      }
      const entered = cleaned.slice(0, CODE_LENGTH - index)
      for (let i = 0; i < entered.length; i += 1) {
        next[index + i] = entered[i]
      }
      return next
    })
    if (cleaned) focusBox(Math.min(index + Math.max(cleaned.length, 1) - 1, CODE_LENGTH - 1))
  }

  function handleKeyDown(index: number, event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Backspace') {
      if (digits[index]) {
        setDigits((prev) => {
          const next = [...prev]
          next[index] = ''
          return next
        })
        setInvalid(false)
      } else if (index > 0) {
        focusBox(index - 1)
      }
      event.preventDefault()
    } else if (event.key === 'ArrowLeft' && index > 0) {
      focusBox(index - 1)
      event.preventDefault()
    } else if (event.key === 'ArrowRight' && index < CODE_LENGTH - 1) {
      focusBox(index + 1)
      event.preventDefault()
    }
  }

  function handlePaste(event: React.ClipboardEvent<HTMLInputElement>) {
    event.preventDefault()
    const pasted = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, CODE_LENGTH)
    if (!pasted) return
    setInvalid(false)
    setDigits((prev) => {
      const next = [...prev]
      for (let i = 0; i < CODE_LENGTH; i += 1) next[i] = pasted[i] ?? ''
      return next
    })
    focusBox(Math.min(pasted.length, CODE_LENGTH - 1))
  }

  async function submit(value: string) {
    if (submitting || value.length !== CODE_LENGTH) return
    setSubmitting(true)
    setInvalid(false)
    const ok = await onVerify(value)
    setSubmitting(false)
    if (!ok) {
      setInvalid(true)
      setDigits(Array(CODE_LENGTH).fill(''))
      focusBox(0)
    }
  }

  return (
    <Stack spacing={3} component="form" noValidate onSubmit={(event) => { event.preventDefault(); void submit(code) }}>
      {/* Shield icon beside heading */}
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
        <Box
          sx={{
            width: 48,
            height: 48,
            borderRadius: '14px',
            background: 'linear-gradient(135deg, #eff6ff 0%, #ecfeff 100%)',
            border: '1px solid #bae6fd',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#0284c7',
            boxShadow: '0 8px 20px -8px rgba(2, 132, 199, 0.35)',
            flexShrink: 0,
          }}
        >
          <ShieldOutlinedIcon sx={{ fontSize: 24 }} />
        </Box>
        <Typography sx={{ fontSize: '0.85rem', color: '#475569', lineHeight: 1.6 }}>
          Codes refresh every 30 seconds — enter the latest one from your authenticator app.
        </Typography>
      </Stack>

      {/* OTP digit boxes */}
      <Stack
        direction="row"
        spacing={{ xs: 0.75, sm: 1 }}
        sx={{ justifyContent: 'center' }}
        onPaste={handlePaste}
      >
        {digits.map((digit, index) => (
          <Box
            key={index}
            component="input"
            ref={(el: HTMLInputElement | null) => { inputRefs.current[index] = el }}
            value={digit}
            onChange={(event: React.ChangeEvent<HTMLInputElement>) => handleChange(index, event.target.value)}
            onKeyDown={(event: React.KeyboardEvent<HTMLInputElement>) => handleKeyDown(index, event)}
            onFocus={(event) => event.target.select()}
            inputMode="numeric"
            autoComplete={index === 0 ? 'one-time-code' : 'off'}
            autoFocus={index === 0}
            maxLength={1}
            aria-label={index === 0 ? 'Authenticator code digit 1' : `Digit ${index + 1}`}
            sx={{
              ...boxSx,
              ...(invalid
                ? {
                    borderColor: '#fca5a5',
                    backgroundColor: '#fef2f2',
                    color: '#b91c1c',
                    animation: 'mfaShake 0.4s ease',
                    '@keyframes mfaShake': {
                      '0%, 100%': { transform: 'translateX(0)' },
                      '25%': { transform: 'translateX(-5px)' },
                      '75%': { transform: 'translateX(5px)' },
                    },
                  }
                : {}),
            }}
          />
        ))}
      </Stack>

      {invalid && (
        <Typography sx={{ textAlign: 'center', fontSize: '0.8rem', fontWeight: 600, color: '#dc2626' }}>
          Incorrect code — please try again.
        </Typography>
      )}

      <Button
        type="submit"
        variant="contained"
        size="large"
        fullWidth
        disabled={!complete || submitting}
        sx={{
          py: 1.4,
          fontWeight: 700,
          fontSize: '0.95rem',
          borderRadius: '12px',
          background: 'linear-gradient(135deg, #2f4ecb 0%, #0f766e 100%)',
          boxShadow: '0 4px 14px -3px rgba(47, 78, 203, 0.35)',
          '&:hover': {
            background: 'linear-gradient(135deg, #243db8 0%, #115e59 100%)',
            boxShadow: '0 6px 20px -4px rgba(47, 78, 203, 0.45)',
          },
          '&.Mui-disabled': { background: '#e2e8f0', color: '#94a3b8', boxShadow: 'none' },
        }}
      >
        {submitting ? <CircularProgress size={22} color="inherit" /> : 'Verify & Sign In'}
      </Button>

      <Stack direction="row" sx={{ justifyContent: 'flex-start', alignItems: 'center' }}>
        <Button
          type="button"
          variant="text"
          size="small"
          startIcon={<ArrowBackOutlinedIcon sx={{ fontSize: 16 }} />}
          onClick={onBack}
          sx={{ color: '#64748b', fontWeight: 600 }}
        >
          Back to sign in
        </Button>
      </Stack>
    </Stack>
  )
}
