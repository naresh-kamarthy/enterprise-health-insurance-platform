import { Box, Stack, Typography } from '@mui/material'
import { alpha } from '@mui/material/styles'

export function LiveBadge({ syncIntervalSeconds = 20 }: { syncIntervalSeconds?: number }) {
  return (
    <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', pr: 0.5 }}>
      <Box
        sx={{
          width: 8,
          height: 8,
          borderRadius: '50%',
          bgcolor: '#10b981',
          boxShadow: `0 0 0 0 ${alpha('#10b981', 0.5)}`,
          animation: 'ehimPulse 1.8s ease-out infinite',
          '@keyframes ehimPulse': {
            '0%': { boxShadow: `0 0 0 0 ${alpha('#10b981', 0.45)}` },
            '70%': { boxShadow: `0 0 0 7px ${alpha('#10b981', 0)}` },
            '100%': { boxShadow: `0 0 0 0 ${alpha('#10b981', 0)}` },
          },
        }}
      />
      <Typography variant="caption" sx={{ fontWeight: 700, color: '#047857', letterSpacing: '0.04em' }}>
        LIVE · {syncIntervalSeconds}S SYNC
      </Typography>
    </Stack>
  )
}
