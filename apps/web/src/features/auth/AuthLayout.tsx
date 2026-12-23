import { Box, Divider, Paper, Stack, Typography } from '@mui/material'
import HealthAndSafetyOutlinedIcon from '@mui/icons-material/HealthAndSafetyOutlined'
import type { ReactNode } from 'react'
import { BrandPanel } from '@/shared/components/BrandPanel'

export function AuthLayout({
  title,
  subtitle,
  eyebrow,
  children,
  footer,
  brand,
  formMaxWidth = 460,
}: {
  title: string
  subtitle: string
  eyebrow?: string
  children: ReactNode
  footer?: ReactNode
  brand?: ReactNode
  formMaxWidth?: number
}) {
  return (
    <Box
      sx={{
        display: 'flex',
        minHeight: '100vh',
        bgcolor: '#f4f6fa',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {brand ?? <BrandPanel />}

      {/* Right Side: Form & Interactive Card */}
      <Box
        sx={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          p: { xs: 2, sm: 2.5, md: 3.5 },
          position: 'relative',
          zIndex: 2,
          background:
            'radial-gradient(800px 500px at 80% 10%, rgba(47, 78, 203, 0.07) 0%, transparent 60%),' +
            'radial-gradient(700px 500px at 10% 90%, rgba(15, 118, 110, 0.06) 0%, transparent 55%),' +
            'linear-gradient(180deg, #fbfcfe 0%, #f1f4f9 100%)',
        }}
      >
        {/* Drifting ambient blobs */}
        <Box
          aria-hidden
          sx={{
            position: 'absolute',
            top: '-12%',
            right: '-8%',
            width: 480,
            height: 480,
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(47, 78, 203, 0.13) 0%, transparent 68%)',
            filter: 'blur(12px)',
            pointerEvents: 'none',
            animation: 'ehimFormDriftA 22s ease-in-out infinite',
            '@keyframes ehimFormDriftA': {
              '0%, 100%': { transform: 'translate(0, 0) scale(1)' },
              '50%': { transform: 'translate(-40px, 30px) scale(1.08)' },
            },
          }}
        />
        <Box
          aria-hidden
          sx={{
            position: 'absolute',
            bottom: '-16%',
            left: '-10%',
            width: 420,
            height: 420,
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(15, 118, 110, 0.11) 0%, transparent 68%)',
            filter: 'blur(14px)',
            pointerEvents: 'none',
            animation: 'ehimFormDriftB 26s ease-in-out infinite',
            '@keyframes ehimFormDriftB': {
              '0%, 100%': { transform: 'translate(0, 0) scale(1)' },
              '50%': { transform: 'translate(36px, -26px) scale(1.1)' },
            },
          }}
        />
        <Box sx={{ width: '100%', maxWidth: formMaxWidth, position: 'relative', zIndex: 1 }}>
          {/* Soft glow behind the card */}
          <Box
            aria-hidden
            sx={{
              position: 'absolute',
              top: '6%',
              left: '50%',
              transform: 'translateX(-50%)',
              width: 460,
              height: 460,
              borderRadius: '50%',
              background:
                'radial-gradient(circle, rgba(47, 78, 203, 0.16) 0%, rgba(15, 118, 110, 0.10) 45%, transparent 70%)',
              filter: 'blur(36px)',
              pointerEvents: 'none',
              zIndex: -1,
            }}
          />
          {/* Mobile Top Brand Bar */}
          <Stack
            direction="row"
            spacing={1.25}
            sx={{
              alignItems: 'center',
              justifyContent: 'space-between',
              mb: { xs: 3, sm: 4 },
              display: { xs: 'flex', md: 'none' },
            }}
          >
            <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
              <Box
                sx={{
                  width: 40,
                  height: 40,
                  borderRadius: '11px',
                  background: 'linear-gradient(135deg, #2f4ecb 0%, #0f766e 100%)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#fff',
                  boxShadow: '0 4px 12px -2px rgba(47, 78, 203, 0.4)',
                }}
              >
                <HealthAndSafetyOutlinedIcon sx={{ fontSize: 22 }} />
              </Box>
              <Box>
                <Typography sx={{ fontWeight: 800, fontSize: '1.05rem', color: '#0f172a', lineHeight: 1.2 }}>
                  CareShield
                </Typography>
                <Typography sx={{ fontSize: '0.68rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Health Insurance
                </Typography>
              </Box>
            </Stack>

            <Box
              sx={{
                px: 1.5,
                py: 0.5,
                borderRadius: '999px',
                bgcolor: '#ffffff',
                border: '1px solid #e2e8f0',
                fontSize: '0.72rem',
                fontWeight: 600,
                color: '#475569',
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
              }}
            >
              <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: '#10b981' }} />
              Secure Portal
            </Box>
          </Stack>

          {/* Elevated Glass Card */}
          <Paper
            elevation={0}
            className="ehim-page-enter"
            sx={{
              p: { xs: 2.5, sm: 3, md: 3.5 },
              pt: { xs: 3.25, sm: 3.75, md: 4 },
              borderRadius: '24px',
              position: 'relative',
              zIndex: 1,
              overflow: 'hidden',
              background: 'rgba(255, 255, 255, 0.97)',
              backdropFilter: 'blur(20px)',
              WebkitBackdropFilter: 'blur(20px)',
              border: '1px solid rgba(226, 232, 240, 0.9)',
              boxShadow:
                '0 28px 60px -24px rgba(16, 24, 40, 0.18), 0 10px 28px -16px rgba(16, 24, 40, 0.10)',
              '&::before': {
                content: '""',
                position: 'absolute',
                top: 0,
                left: '12%',
                right: '12%',
                height: 3,
                borderRadius: '0 0 999px 999px',
                background: 'linear-gradient(90deg, #2f4ecb, #0f766e)',
                opacity: 0.9,
              },
            }}
          >
            {eyebrow && (
              <Typography
                sx={{
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  letterSpacing: '0.14em',
                  textTransform: 'uppercase',
                  color: '#2f4ecb',
                  mb: 0.75,
                }}
              >
                {eyebrow}
              </Typography>
            )}
            <Typography
              variant="h4"
              component="h1"
              sx={{
                fontWeight: 800,
                letterSpacing: '-0.03em',
                color: '#0f172a',
                lineHeight: 1.2,
              }}
            >
              {title}
            </Typography>
            <Typography
              color="text.secondary"
              sx={{
                mt: 0.75,
                mb: 2.5,
                fontSize: '0.92rem',
                lineHeight: 1.5,
              }}
            >
              {subtitle}
            </Typography>

            {children}

            {footer && (
              <>
                <Divider sx={{ my: 2.5, borderColor: '#f1f5f9' }} />
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ textAlign: 'center', fontSize: '0.85rem' }}
                >
                  {footer}
                </Typography>
              </>
            )}
          </Paper>
        </Box>
      </Box>
    </Box>
  )
}
