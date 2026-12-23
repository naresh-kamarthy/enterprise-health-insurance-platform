import { Box, Stack, Typography } from '@mui/material'
import HealthAndSafetyOutlinedIcon from '@mui/icons-material/HealthAndSafetyOutlined'
import PersonOutlinedIcon from '@mui/icons-material/PersonOutlined'
import MarkEmailReadOutlinedIcon from '@mui/icons-material/MarkEmailReadOutlined'
import FactCheckOutlinedIcon from '@mui/icons-material/FactCheckOutlined'
import WorkspacePremiumOutlinedIcon from '@mui/icons-material/WorkspacePremiumOutlined'
import VerifiedUserOutlinedIcon from '@mui/icons-material/VerifiedUserOutlined'

const JOURNEY_STEPS = [
  { icon: PersonOutlinedIcon, title: 'Create your account', text: 'Basic details, password and address' },
  { icon: MarkEmailReadOutlinedIcon, title: 'Verify your email', text: 'Confirm with a one-time code' },
  { icon: FactCheckOutlinedIcon, title: 'We review your ID', text: 'Our team verifies your document' },
  { icon: WorkspacePremiumOutlinedIcon, title: 'Coverage activated', text: 'Start using your health plan' },
]

const TRUST_ITEMS = [
  { icon: VerifiedUserOutlinedIcon, label: 'Documents private' },
]

export function RegisterAside() {
  return (
    <Box
      sx={{
        display: { xs: 'none', md: 'flex' },
        flexDirection: 'column',
        width: '34%',
        maxWidth: 430,
        flexShrink: 0,
        p: { md: 4.5, lg: 5.5 },
        color: '#e2e8f0',
        background:
          'radial-gradient(900px 550px at 110% -15%, rgba(15, 118, 110, 0.32), transparent 60%),' +
          'radial-gradient(800px 500px at -15% 115%, rgba(47, 78, 203, 0.32), transparent 55%),' +
          'linear-gradient(160deg, #060b18 0%, #0f172a 55%, #0c1e2e 100%)',
        position: 'relative',
        overflow: 'hidden',
        borderRight: '1px solid rgba(255, 255, 255, 0.06)',
      }}
    >
      {/* Ambient grid texture */}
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
      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          top: '-10%',
          right: '-15%',
          width: 320,
          height: 320,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(14, 165, 233, 0.14) 0%, transparent 70%)',
          pointerEvents: 'none',
        }}
      />

      {/* Header */}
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
          }}
        >
          <HealthAndSafetyOutlinedIcon sx={{ fontSize: 24 }} />
        </Box>
        <Box>
          <Typography sx={{ fontWeight: 800, fontSize: '1.2rem', letterSpacing: '-0.02em', color: '#ffffff', lineHeight: 1.2 }}>
            CareShield
          </Typography>
          <Typography sx={{ fontSize: '0.72rem', fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#38bdf8' }}>
            Health Insurance
          </Typography>
        </Box>
      </Stack>

      {/* Hero */}
      <Box sx={{ position: 'relative', zIndex: 1, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        <Typography
          sx={{
            fontWeight: 800,
            letterSpacing: '-0.03em',
            color: '#ffffff',
            lineHeight: 1.15,
            fontSize: { md: '1.7rem', lg: '2rem' },
          }}
        >
          Your health cover starts here
        </Typography>
        <Typography sx={{ mt: 1.5, color: '#94a3b8', fontSize: '0.9rem', lineHeight: 1.55, maxWidth: 340 }}>
          Join CareShield in four quick steps — it takes less than five minutes.
        </Typography>

        {/* Journey steps */}
        <Stack spacing={0} sx={{ mt: 3.5 }}>
          {JOURNEY_STEPS.map((step, index) => {
            const Icon = step.icon
            const isLast = index === JOURNEY_STEPS.length - 1
            return (
              <Stack key={step.title} direction="row" spacing={2} sx={{ alignItems: 'stretch' }}>
                <Stack sx={{ alignItems: 'center', width: 36, flexShrink: 0 }}>
                  <Box
                    sx={{
                      width: 36,
                      height: 36,
                      borderRadius: '10px',
                      bgcolor: 'rgba(47, 78, 203, 0.16)',
                      border: '1px solid rgba(56, 189, 248, 0.25)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#38bdf8',
                      flexShrink: 0,
                    }}
                  >
                    <Icon sx={{ fontSize: 18 }} />
                  </Box>
                  {!isLast && (
                    <Box
                      sx={{
                        flex: 1,
                        width: 2,
                        my: 0.75,
                        borderRadius: 1,
                        background: 'linear-gradient(180deg, rgba(56, 189, 248, 0.4), rgba(45, 212, 191, 0.25))',
                      }}
                    />
                  )}
                </Stack>
                <Box sx={{ pb: isLast ? 0 : 2.5, pt: 0.5 }}>
                  <Typography sx={{ fontWeight: 700, fontSize: '0.88rem', color: '#f1f5f9', lineHeight: 1.3 }}>
                    {step.title}
                  </Typography>
                  <Typography sx={{ color: '#94a3b8', fontSize: '0.78rem', lineHeight: 1.45, mt: 0.25 }}>
                    {step.text}
                  </Typography>
                </Box>
              </Stack>
            )
          })}
        </Stack>
      </Box>

      {/* Trust badges */}
      <Stack
        direction="row"
        spacing={1.5}
        sx={{
          position: 'relative',
          zIndex: 1,
          flexShrink: 0,
          flexWrap: 'wrap',
          rowGap: 1,
        }}
      >
        {TRUST_ITEMS.map(({ icon: Icon, label }) => (
          <Stack
            key={label}
            direction="row"
            spacing={0.75}
            sx={{
              alignItems: 'center',
              px: 1.5,
              py: 0.75,
              borderRadius: '999px',
              bgcolor: 'rgba(255, 255, 255, 0.05)',
              border: '1px solid rgba(255, 255, 255, 0.09)',
            }}
          >
            <Icon sx={{ fontSize: 14, color: '#34d399' }} />
            <Typography sx={{ color: '#cbd5e1', fontSize: '0.72rem', fontWeight: 600 }}>{label}</Typography>
          </Stack>
        ))}
      </Stack>
    </Box>
  )
}
