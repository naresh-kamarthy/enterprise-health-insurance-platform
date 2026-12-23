import { Box, Stack, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import CheckCircleOutlineOutlinedIcon from '@mui/icons-material/CheckCircleOutlineOutlined'
import { STEPS } from './registerForm'

export function FieldLabel({ children }: { children: ReactNode }) {
  return (
    <Typography
      variant="caption"
      sx={{
        fontWeight: 700,
        letterSpacing: '0.08em',
        textTransform: 'uppercase',
        color: '#64748b',
        display: 'block',
        mb: 1.5,
      }}
    >
      {children}
    </Typography>
  )
}

export function RegisterStepper({ activeStep }: { activeStep: number }) {
  const circleSize = 32
  const trackTop = circleSize / 2
  // Circle centers sit at (index + 0.5) / STEPS.length of the row width.
  const centerPct = (index: number) => ((index + 0.5) / STEPS.length) * 100
  const progressPct = (activeStep / (STEPS.length - 1)) * (centerPct(STEPS.length - 1) - centerPct(0))

  return (
    <Box sx={{ mb: 3, position: 'relative' }}>
      {/* Connector track */}
      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          top: trackTop,
          left: `${centerPct(0)}%`,
          right: `${100 - centerPct(STEPS.length - 1)}%`,
          height: 2,
          borderRadius: 1,
          bgcolor: '#e2e8f0',
        }}
      />
      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          top: trackTop,
          left: `${centerPct(0)}%`,
          width: `${progressPct}%`,
          height: 2,
          borderRadius: 1,
          bgcolor: '#2f4ecb',
          transition: 'width 0.3s ease',
        }}
      />
      <Stack direction="row">
        {STEPS.map((step, index) => {
          const isDone = index < activeStep
          const isActive = index === activeStep
          const isFilled = isDone || isActive
          return (
            <Box
              key={step.title}
              sx={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 0.75,
                position: 'relative',
                zIndex: 1,
              }}
            >
              <Box
                sx={{
                  width: circleSize,
                  height: circleSize,
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  bgcolor: isFilled ? '#2f4ecb' : '#ffffff',
                  color: isFilled ? '#fff' : '#94a3b8',
                  border: `2px solid ${isFilled ? '#2f4ecb' : '#e2e8f0'}`,
                  transition: 'all 0.25s ease',
                  boxShadow: isActive ? '0 0 0 4px rgba(47, 78, 203, 0.15)' : 'none',
                }}
              >
                {isDone ? <CheckCircleOutlineOutlinedIcon sx={{ fontSize: 18 }} /> : index + 1}
              </Box>
              <Typography
                sx={{
                  fontSize: { xs: '0.62rem', sm: '0.72rem' },
                  fontWeight: isActive ? 700 : 500,
                  color: isActive ? '#0f172a' : isDone ? '#334155' : '#94a3b8',
                  textAlign: 'center',
                  lineHeight: 1.25,
                  px: 0.5,
                }}
              >
                {step.title}
              </Typography>
            </Box>
          )
        })}
      </Stack>
      {/* Mobile progress summary */}
      <Stack
        direction="row"
        sx={{
          justifyContent: 'space-between',
          alignItems: 'center',
          mt: 1,
          display: { xs: 'flex', sm: 'none' },
        }}
      >
        <Typography variant="caption" sx={{ fontWeight: 600, color: '#475569' }}>
          Step {activeStep + 1} of {STEPS.length}
        </Typography>
        <Typography variant="caption" sx={{ fontWeight: 600, color: '#2f4ecb' }}>
          {STEPS[activeStep].title}
        </Typography>
      </Stack>
    </Box>
  )
}
