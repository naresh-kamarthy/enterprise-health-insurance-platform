import { Box, Chip, Stack, Typography } from '@mui/material'
import type { ClaimSignal, ClaimSignalType } from '@ehim/contracts'
import { formatDateTimeIN } from '@/shared/lib/format'

const SIGNAL_TYPE_LABELS: Record<ClaimSignalType, string> = {
  DUPLICATE_CLAIM_WINDOW: 'Duplicate claim window',
  HIGH_VALUE_CLAIM: 'High-value claim',
  MISSING_PRIOR_AUTHORIZATION: 'Missing prior authorization',
  AI_RISK_ASSESSMENT: 'AI risk assessment',
}

const SIGNAL_TONES: Record<ClaimSignalType, 'warning' | 'error' | 'info'> = {
  DUPLICATE_CLAIM_WINDOW: 'warning',
  HIGH_VALUE_CLAIM: 'warning',
  MISSING_PRIOR_AUTHORIZATION: 'info',
  AI_RISK_ASSESSMENT: 'error',
}

/** * Renders claim fraud/risk signals with their provenance: rule id and
 * version, confidence, disposition status, and the examiner-facing detail
 * (AI assessments include the model tag and flagged reasons).
 */
export function ClaimSignals({ signals }: { signals: ClaimSignal[] }) {
  if (signals.length === 0) return null
  return (
    <Stack spacing={0.75} sx={{ mt: 0.5 }}>
      {signals.map((item) => (
        <Box key={item.id}>
          <Stack
            direction="row"
            spacing={1}
            sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.5 }}
          >
            <Chip
              size="small"
              variant="outlined"
              color={SIGNAL_TONES[item.type]}
              label={SIGNAL_TYPE_LABELS[item.type]}
            />
            <Typography variant="caption" color="text.secondary">
              {Math.round(item.confidence * 100)}% confidence · {item.ruleId} v
              {item.ruleVersion} · {formatDateTimeIN(item.raisedAt)}
            </Typography>
            {item.status !== 'OPEN' && (
              <Chip size="small" variant="outlined" label={item.status} />
            )}
          </Stack>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: 'block', whiteSpace: 'pre-line' }}
          >
            {item.detail}
          </Typography>
        </Box>
      ))}
    </Stack>
  )
}
