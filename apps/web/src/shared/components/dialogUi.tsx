import { Box, Typography } from '@mui/material'
import type { ReactNode } from 'react'

/** Section heading used inside form dialogs across features. */
export function DialogSection({
  title,
  caption,
  children,
}: {
  title: string
  caption?: string
  children: ReactNode
}) {
  return (
    <Box
      sx={{
        pt: 2,
        mt: 1,
        borderTop: '1px solid #f1f5f9',
        '&:first-of-type': { borderTop: 'none', pt: 0, mt: 0 },
      }}
    >
      <Typography
        sx={{
          fontSize: '0.64rem',
          fontWeight: 800,
          letterSpacing: '0.1em',
          textTransform: 'uppercase',
          color: '#98a2b3',
        }}
      >
        {title}
      </Typography>
      {caption ? (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.4 }}>
          {caption}
        </Typography>
      ) : null}
      <Box sx={{ mt: 1.5 }}>{children}</Box>
    </Box>
  )
}
