import { Box, CircularProgress, CssBaseline, Stack, ThemeProvider, Typography } from '@mui/material'
import { QueryClientProvider } from '@tanstack/react-query'
import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { queryClient } from '@/shared/lib/queryClient'
import { theme } from './theme/theme'
import './index.css'

// The router, toast context, and date-picker localization are all inside this
// async boundary so the entry chunk stays limited to theme + query client.
// oxlint-disable-next-line react/only-export-components -- entry module, not fast-refreshable
const AppProviders = lazy(() => import('./app/AppProviders'))

const rootElement = document.getElementById('root')

if (!rootElement) {
  throw new Error('Root element was not found')
}

const bootFallback = (
  <Box
    role="status"
    aria-label="Starting CareShield"
    sx={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
  >
    <Stack spacing={2} sx={{ alignItems: 'center' }}>
      <CircularProgress size={32} />
      <Typography variant="body2" color="text.secondary">
        Starting CareShield workspace…
      </Typography>
    </Stack>
  </Box>
)

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <Suspense fallback={bootFallback}>
          <AppProviders />
        </Suspense>
      </ThemeProvider>
    </QueryClientProvider>
  </StrictMode>,
)
