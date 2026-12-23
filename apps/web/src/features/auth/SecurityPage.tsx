import DevicesOutlinedIcon from '@mui/icons-material/DevicesOutlined'
import GppGoodOutlinedIcon from '@mui/icons-material/GppGoodOutlined'
import LaptopOutlinedIcon from '@mui/icons-material/LaptopOutlined'
import ShieldOutlinedIcon from '@mui/icons-material/ShieldOutlined'
import SmartphoneOutlinedIcon from '@mui/icons-material/SmartphoneOutlined'
import {
  Alert,
  Box,
  Button,
  Chip,
  Grid,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material'
import QRCode from 'react-qr-code'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Controller, useForm } from 'react-hook-form'
import { z } from 'zod'
import { AppShell } from '@/app/shell/AppShell'
import { formatDateTimeIN } from '@/shared/lib/format'
import { AsyncState, SectionCard } from '@/shared/components/ui'
import { useToast } from '@/shared/components/toastContext'
import {
  beginMfaEnrollment,
  confirmMfaEnrollment,
  fetchAuthSessions,
  fetchMe,
  revokeAuthSession,
} from './api'

const mfaCodeSchema = z.object({
  code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code'),
})

type MfaCodeFormValues = z.infer<typeof mfaCodeSchema>

function describeIp(ipAddress: string | null) {
  if (!ipAddress) return null
  if (ipAddress === '::1' || ipAddress === '127.0.0.1' || ipAddress === '::ffff:127.0.0.1') {
    return 'Localhost'
  }
  return `IP ${ipAddress}`
}

function describeSession(userAgent: string | null) {
  if (!userAgent) return { label: 'Unknown device', isMobile: false }
  const browser = /Edg\//.test(userAgent)
    ? 'Edge'
    : /OPR\//.test(userAgent)
      ? 'Opera'
      : /Chrome\//.test(userAgent)
        ? 'Chrome'
        : /Firefox\//.test(userAgent)
          ? 'Firefox'
          : /Safari\//.test(userAgent)
            ? 'Safari'
            : 'Browser'
  const os = /Windows/.test(userAgent)
    ? 'Windows'
    : /Android/.test(userAgent)
      ? 'Android'
      : /iPhone|iPad/.test(userAgent)
        ? 'iOS'
        : /Mac OS/.test(userAgent)
          ? 'macOS'
          : /Linux/.test(userAgent)
            ? 'Linux'
            : 'unknown OS'
  return {
    label: `${browser} on ${os}`,
    isMobile: /Mobile|Android|iPhone|iPad/.test(userAgent),
  }
}

export function SecurityPage() {
  const queryClient = useQueryClient()
  const toast = useToast()
  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<MfaCodeFormValues>({
    resolver: zodResolver(mfaCodeSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: { code: '' },
  })

  const meQuery = useQuery({ queryKey: ['auth', 'me'], queryFn: fetchMe })
  const sessionsQuery = useQuery({ queryKey: ['auth', 'sessions'], queryFn: fetchAuthSessions })

  const enrollMutation = useMutation({
    mutationFn: beginMfaEnrollment,
    onError: (error) => toast.error((error as Error).message),
  })

  const verifyMutation = useMutation({
    mutationFn: (code: string) => confirmMfaEnrollment(code),
    onSuccess: () => {
      toast.success('TOTP MFA is now enabled on your account.')
      reset({ code: '' })
      enrollMutation.reset()
      void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
    },
    onError: (error) => toast.error((error as Error).message),
  })

  const revokeMutation = useMutation({
    mutationFn: (sessionId: string) => revokeAuthSession(sessionId),
    onSuccess: () => {
      toast.success('Session ended.')
      void queryClient.invalidateQueries({ queryKey: ['auth', 'sessions'] })
    },
    onError: (error) => toast.error((error as Error).message),
  })

  const me = meQuery.data
  const sessions = sessionsQuery.data ?? []

  return (
    <AppShell>
      <Grid container spacing={3} sx={{ pt: { xs: 2, md: 3 } }}>
        <Grid size={{ xs: 12, md: 6 }}>
          <SectionCard
            title="Multi-factor authentication (TOTP)"
            actions={
              me ? (
                <Chip
                  size="small"
                  color={me.mfaEnabled ? 'success' : 'warning'}
                  label={me.mfaEnabled ? 'MFA Enabled' : 'MFA Disabled'}
                />
              ) : undefined
            }
          >
              {meQuery.isPending && <Typography color="text.secondary">Loading security status…</Typography>}
              {meQuery.isError && <Alert severity="error">{meQuery.error.message}</Alert>}

              {me && (
                <Stack spacing={2}>
                  {me.mfaEnabled && (
                    <Box
                      sx={{
                        display: 'flex',
                        gap: 1.5,
                        alignItems: 'flex-start',
                        p: 2,
                        borderRadius: '14px',
                        bgcolor: '#ecfdf3',
                        border: '1px solid #a6f4c5',
                      }}
                    >
                      <GppGoodOutlinedIcon sx={{ color: '#067647', mt: 0.2 }} />
                      <Box>
                        <Typography variant="body2" sx={{ fontWeight: 700, color: '#067647' }}>
                          Two-factor authentication is active
                        </Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.3, lineHeight: 1.5 }}>
                          Your account requires a 6-digit authenticator code at every sign-in.
                        </Typography>
                      </Box>
                    </Box>
                  )}

                  {!me.mfaEnabled && !enrollMutation.data && (
                    <Box>
                      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1 }}>
                        <ShieldOutlinedIcon sx={{ fontSize: 20, color: '#2f4ecb' }} />
                        <Typography variant="body2" sx={{ fontWeight: 700, color: '#101828' }}>
                          Add an extra layer of protection
                        </Typography>
                      </Stack>
                      <Typography variant="body2" color="text.secondary" sx={{ mb: 2, lineHeight: 1.6 }}>
                        Even if someone learns your password, they cannot sign in without the
                        6-digit code from your authenticator app.
                      </Typography>
                      <Button
                        variant="contained"
                        disabled={enrollMutation.isPending}
                        onClick={() => enrollMutation.mutate()}
                      >
                        {enrollMutation.isPending ? 'Preparing secret…' : 'Set up authenticator app'}
                      </Button>
                    </Box>
                  )}

                  {enrollMutation.data && (
                    <Box
                      sx={{ p: 2, borderRadius: 2, bgcolor: '#f8fafc', border: '1px solid #e2e8f0' }}
                    >
                      <Typography variant="subtitle2" sx={{ fontWeight: 700 }} gutterBottom>
                        Add this secret to your authenticator app
                      </Typography>
                      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2 }}>
                        <Box
                          sx={{
                            p: 1,
                            width: 'fit-content',
                            bgcolor: '#ffffff',
                            border: '1px solid #e2e8f0',
                            borderRadius: 2,
                          }}
                        >
                          <QRCode value={enrollMutation.data.otpauthUrl} size={160} />
                        </Box>
                        <Stack spacing={1} sx={{ justifyContent: 'center' }}>
                          <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                            Scan with your authenticator app, or enter manually:
                          </Typography>
                          <Typography variant="body2" sx={{ fontFamily: 'monospace', wordBreak: 'break-all' }}>
                            Secret: {enrollMutation.data.secret}
                          </Typography>
                          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', wordBreak: 'break-all' }}>
                            URI: {enrollMutation.data.otpauthUrl}
                          </Typography>
                        </Stack>
                      </Stack>

                      <Stack
                        component="form"
                        direction={{ xs: 'column', sm: 'row' }}
                        spacing={1.5}
                        onSubmit={handleSubmit((values) => verifyMutation.mutate(values.code))}
                        noValidate
                      >
                        <Controller
                          name="code"
                          control={control}
                          render={({ field }) => (
                            <TextField
                              {...field}
                              size="small"
                              label="6-digit code"
                              onChange={(event) =>
                                field.onChange(event.target.value.replace(/\D/g, '').slice(0, 6))
                              }
                              error={Boolean(errors.code)}
                              helperText={errors.code?.message}
                              slotProps={{ htmlInput: { inputMode: 'numeric' } }}
                            />
                          )}
                        />
                        <Button
                          type="submit"
                          variant="contained"
                          disabled={isSubmitting || verifyMutation.isPending}
                        >
                          {verifyMutation.isPending ? 'Verifying…' : 'Confirm MFA'}
                        </Button>
                      </Stack>
                    </Box>
                  )}
                </Stack>
              )}
          </SectionCard>
        </Grid>

        <Grid size={{ xs: 12, md: 6 }}>
          <SectionCard
            title="Active sessions"
            subtitle="Devices currently signed in to your account. End any session you don't recognize."
          >
              <AsyncState
                isPending={sessionsQuery.isPending}
                isError={sessionsQuery.isError}
                error={sessionsQuery.error}
                isEmpty={sessions.length === 0}
                emptyTitle="No active refresh sessions"
                emptyDescription="Sessions are created when you sign in."
              >
                <Box
                  sx={{
                    maxHeight: 420,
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
                <Stack spacing={1.5}>
                  {sessions.map((session) => {
                    const device = describeSession(session.userAgent)
                    const DeviceIcon = device.isMobile
                      ? SmartphoneOutlinedIcon
                      : session.userAgent
                        ? LaptopOutlinedIcon
                        : DevicesOutlinedIcon
                    return (
                      <Stack
                        key={session.id}
                        direction="row"
                        spacing={1.5}
                        sx={{
                          alignItems: 'center',
                          p: 1.5,
                          borderRadius: 2,
                          border: '1px solid #e2e8f0',
                          bgcolor: session.isCurrent ? '#f0fdf4' : '#ffffff',
                        }}
                      >
                        <Box
                          sx={{
                            width: 40,
                            height: 40,
                            borderRadius: '10px',
                            bgcolor: '#eff6ff',
                            color: '#2f4ecb',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          <DeviceIcon sx={{ fontSize: 20 }} />
                        </Box>
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                            <Typography variant="body2" sx={{ fontWeight: 700, color: '#0f172a' }}>
                              {device.label}
                            </Typography>
                            {session.isCurrent && (
                              <Chip size="small" color="success" variant="outlined" label="This device" />
                            )}
                          </Stack>
                          <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                            Session {session.id}
                          </Typography>
                          <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                            {describeIp(session.ipAddress) ? `${describeIp(session.ipAddress)} · ` : ''}
                            Signed in {formatDateTimeIN(session.createdAt)}
                          </Typography>
                        </Box>
                        <Tooltip
                          title={
                            session.isCurrent
                              ? 'Sign out of this device'
                              : 'End this session — the device will need to sign in again'
                          }
                        >
                          <span>
                            <Button
                              size="small"
                              color={session.isCurrent ? 'warning' : 'error'}
                              variant="outlined"
                              disabled={revokeMutation.isPending}
                              onClick={() => revokeMutation.mutate(session.id)}
                            >
                              {session.isCurrent ? 'Sign out' : 'End session'}
                            </Button>
                          </span>
                        </Tooltip>
                      </Stack>
                    )
                  })}
                </Stack>
                </Box>
              </AsyncState>
          </SectionCard>
        </Grid>
      </Grid>
    </AppShell>
  )
}
