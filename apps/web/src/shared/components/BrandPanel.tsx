import { Box, Stack, Typography } from '@mui/material'
import HealthAndSafetyOutlinedIcon from '@mui/icons-material/HealthAndSafetyOutlined'
import QueryStatsOutlinedIcon from '@mui/icons-material/QueryStatsOutlined'
import FactCheckOutlinedIcon from '@mui/icons-material/FactCheckOutlined'
import HubOutlinedIcon from '@mui/icons-material/HubOutlined'

const CAPABILITIES = [
  {
    icon: QueryStatsOutlinedIcon,
    title: 'Real-time claims adjudication',
    caption: 'Rule-based decisions with AI risk signals',
    tint: 'rgba(96, 165, 250, 0.14)',
    color: '#60a5fa',
  },
  {
    icon: FactCheckOutlinedIcon,
    title: 'Security & governance',
    caption: 'Encrypted PII, MFA, and a complete audit trail',
    tint: 'rgba(45, 212, 191, 0.14)',
    color: '#2dd4bf',
  },
  {
    icon: HubOutlinedIcon,
    title: 'Role-based workspaces',
    caption: 'Dedicated views for every insurance function',
    tint: 'rgba(167, 139, 250, 0.14)',
    color: '#a78bfa',
  },
] as const

export function BrandPanel({
  subtitle = 'Enterprise Health Insurance',
  description = 'Quotes, policies, claims, providers, and finance — the complete health-insurance lifecycle in one secure workspace.',
  statusText = 'All systems operational · Synthetic Reference Environment',
}: {
  subtitle?: string
  description?: string
  statusText?: string
}) {
  return (
    <Box
      sx={{
        display: { xs: 'none', md: 'flex' },
        flexDirection: 'column',
        width: '46%',
        maxWidth: 580,
        p: { md: 5, lg: 6 },
        color: '#e2e8f0',
        background:
          'radial-gradient(1100px 650px at 110% -15%, rgba(15, 118, 110, 0.30), transparent 60%),' +
          'radial-gradient(900px 550px at -15% 115%, rgba(47, 78, 203, 0.34), transparent 55%),' +
          'linear-gradient(160deg, #05070f 0%, #0b1220 48%, #0e1b2e 100%)',
        position: 'relative',
        overflow: 'hidden',
        borderRight: '1px solid rgba(255, 255, 255, 0.06)',
      }}
    >
      {/* Animated aurora blobs */}
      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          top: '-20%',
          right: '-12%',
          width: 420,
          height: 420,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(47, 78, 203, 0.32) 0%, transparent 68%)',
          filter: 'blur(10px)',
          animation: 'ehimAuroraA 16s ease-in-out infinite',
          '@keyframes ehimAuroraA': {
            '0%, 100%': { transform: 'translate(0, 0) scale(1)' },
            '50%': { transform: 'translate(-36px, 28px) scale(1.1)' },
          },
        }}
      />
      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          bottom: '-18%',
          left: '-14%',
          width: 460,
          height: 460,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(15, 118, 110, 0.30) 0%, transparent 68%)',
          filter: 'blur(12px)',
          animation: 'ehimAuroraB 19s ease-in-out infinite',
          '@keyframes ehimAuroraB': {
            '0%, 100%': { transform: 'translate(0, 0) scale(1)' },
            '50%': { transform: 'translate(40px, -30px) scale(1.12)' },
          },
        }}
      />
      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          top: '38%',
          left: '30%',
          width: 240,
          height: 240,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(56, 189, 248, 0.14) 0%, transparent 70%)',
          filter: 'blur(8px)',
          animation: 'ehimAuroraC 22s ease-in-out infinite',
          '@keyframes ehimAuroraC': {
            '0%, 100%': { transform: 'translate(0, 0) scale(1)', opacity: 0.7 },
            '50%': { transform: 'translate(24px, -20px) scale(1.15)', opacity: 1 },
          },
        }}
      />

      {/* Grid texture */}
      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          inset: 0,
          backgroundImage:
            'linear-gradient(rgba(148,163,184,0.05) 1px, transparent 1px),' +
            'linear-gradient(90deg, rgba(148,163,184,0.05) 1px, transparent 1px)',
          backgroundSize: '40px 40px',
          maskImage: 'radial-gradient(ellipse at 40% 30%, black 25%, transparent 75%)',
          WebkitMaskImage: 'radial-gradient(ellipse at 40% 30%, black 25%, transparent 75%)',
        }}
      />

      {/* Top Header */}
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', position: 'relative', zIndex: 1 }}>
        <Box
          sx={{
            width: 44,
            height: 44,
            borderRadius: '12px',
            background: 'linear-gradient(135deg, #2f4ecb 0%, #0f766e 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#fff',
            boxShadow: '0 10px 28px -8px rgba(47, 78, 203, 0.65)',
            position: 'relative',
            '&::after': {
              content: '""',
              position: 'absolute',
              inset: '-1px',
              borderRadius: 'inherit',
              padding: 1,
              background: 'linear-gradient(135deg, rgba(255,255,255,0.5), transparent 45%)',
              WebkitMask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
              WebkitMaskComposite: 'xor',
              maskComposite: 'exclude',
              opacity: 0.7,
            },
          }}
        >
          <HealthAndSafetyOutlinedIcon sx={{ fontSize: 24 }} />
        </Box>
        <Box>
          <Typography sx={{ fontWeight: 800, fontSize: '1.2rem', letterSpacing: '-0.02em', color: '#ffffff', lineHeight: 1.2 }}>
            CareShield
          </Typography>
          <Typography sx={{ fontSize: '0.72rem', fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#38bdf8' }}>
            Health Insurance Operations
          </Typography>
        </Box>
      </Stack>

      {/* Hero */}
      <Box
        sx={{
          position: 'relative',
          zIndex: 1,
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          py: 4,
        }}
      >
        <Typography
          variant="h3"
          sx={{
            fontWeight: 800,
            letterSpacing: '-0.025em',
            color: '#ffffff',
            lineHeight: 1.15,
            maxWidth: 500,
            fontSize: { md: '1.45rem', lg: '1.85rem' },
          }}
        >
          {subtitle}
        </Typography>
        <Typography sx={{ mt: 2, color: '#94a3b8', maxWidth: 420, fontSize: '0.92rem', lineHeight: 1.55 }}>
          {description}
        </Typography>

        {/* Glass capabilities card */}
        <Box
          sx={{
            mt: 4,
            borderRadius: '18px',
            background: 'rgba(255, 255, 255, 0.045)',
            backdropFilter: 'blur(14px)',
            WebkitBackdropFilter: 'blur(14px)',
            border: '1px solid rgba(255, 255, 255, 0.09)',
            boxShadow: '0 24px 50px -24px rgba(0, 0, 0, 0.55)',
            overflow: 'hidden',
            maxWidth: 460,
          }}
        >
          {CAPABILITIES.map((capability, index) => {
            const Icon = capability.icon
            return (
              <Stack
                key={capability.title}
                direction="row"
                spacing={2}
                sx={{
                  alignItems: 'center',
                  px: 2.25,
                  py: 1.75,
                  borderTop: index === 0 ? 'none' : '1px solid rgba(255, 255, 255, 0.07)',
                }}
              >
                <Box
                  sx={{
                    width: 38,
                    height: 38,
                    borderRadius: '11px',
                    bgcolor: capability.tint,
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: capability.color,
                    flexShrink: 0,
                  }}
                >
                  <Icon sx={{ fontSize: 20 }} />
                </Box>
                <Box sx={{ minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 700, fontSize: '0.84rem', color: '#f1f5f9', lineHeight: 1.3 }}>
                    {capability.title}
                  </Typography>
                  <Typography sx={{ color: '#94a3b8', fontSize: '0.74rem', lineHeight: 1.4, mt: 0.25 }}>
                    {capability.caption}
                  </Typography>
                </Box>
              </Stack>
            )
          })}
        </Box>
      </Box>

      {/* Bottom Status Bar */}
      <Box
        sx={{
          position: 'relative',
          zIndex: 1,
          flexShrink: 0,
          display: 'inline-flex',
          alignItems: 'center',
          alignSelf: 'flex-start',
          gap: 1.25,
          px: 1.75,
          py: 1,
          borderRadius: '999px',
          bgcolor: 'rgba(255, 255, 255, 0.04)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          backdropFilter: 'blur(10px)',
          WebkitBackdropFilter: 'blur(10px)',
        }}
      >
        <Box
          sx={{
            width: 7,
            height: 7,
            borderRadius: '50%',
            bgcolor: '#34d399',
            flexShrink: 0,
            animation: 'ehimPulse 2.4s ease-out infinite',
            '@keyframes ehimPulse': {
              '0%': { boxShadow: '0 0 0 0 rgba(52, 211, 153, 0.4)' },
              '70%': { boxShadow: '0 0 0 9px rgba(52, 211, 153, 0)' },
              '100%': { boxShadow: '0 0 0 0 rgba(52, 211, 153, 0)' },
            },
          }}
        />
        <Typography sx={{ color: '#94a3b8', fontSize: '0.75rem', lineHeight: 1.4 }}>
          {statusText}
        </Typography>
      </Box>
    </Box>
  )
}
