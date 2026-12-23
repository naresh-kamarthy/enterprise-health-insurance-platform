import {
  Alert,
  Box,
  Card,
  CardContent,
  Chip,
  Divider,
  Skeleton,
  Stack,
  Typography,
  type ChipProps,
  type SxProps,
  type Theme,
} from '@mui/material'
import ChevronRightOutlinedIcon from '@mui/icons-material/ChevronRightOutlined'
import ErrorOutlinedIcon from '@mui/icons-material/ErrorOutlined'
import InboxOutlinedIcon from '@mui/icons-material/InboxOutlined'
import type { ReactNode } from 'react'

/**
 * Shared presentational primitives for the CareShield workspace.
 * Pages compose these instead of re-implementing card headers, KPI tiles,
 * status pills, filter bars, and async states.
 */

const DISPLAY_FONT = '"Sora", Inter, sans-serif'

export function SectionCard({
  title,
  subtitle,
  eyebrow,
  actions,
  children,
  sx,
  contentSx,
  disableHeaderDivider = false,
}: {
  title?: ReactNode
  subtitle?: ReactNode
  eyebrow?: ReactNode
  actions?: ReactNode
  children: ReactNode
  sx?: SxProps<Theme>
  contentSx?: SxProps<Theme>
  disableHeaderDivider?: boolean
}) {
  const hasHeader = title != null || subtitle != null || eyebrow != null || actions != null
  return (
    <Card variant="outlined" sx={{ height: '100%', ...sx }}>
      {hasHeader && (
        <Box sx={{ px: { xs: 2, sm: 3 }, pt: { xs: 2, sm: 2.5 }, pb: disableHeaderDivider ? 0 : 2 }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1.5}
            sx={{ alignItems: { sm: 'center' }, justifyContent: 'space-between' }}
          >
            <Box sx={{ minWidth: 0 }}>
              {eyebrow != null && (
                <Typography
                  variant="caption"
                  sx={{
                    display: 'block',
                    mb: 0.35,
                    fontWeight: 700,
                    letterSpacing: '0.09em',
                    textTransform: 'uppercase',
                    color: 'primary.main',
                  }}
                >
                  {eyebrow}
                </Typography>
              )}
              {title != null && (
                <Typography
                  variant="h6"
                  component="h2"
                  sx={{
                    fontFamily: DISPLAY_FONT,
                    fontSize: '1.04rem',
                    fontWeight: 700,
                    letterSpacing: '-0.02em',
                    color: '#101828',
                    lineHeight: 1.3,
                  }}
                >
                  {title}
                </Typography>
              )}
              {subtitle != null && (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.45, fontSize: '0.83rem', lineHeight: 1.5 }}>
                  {subtitle}
                </Typography>
              )}
            </Box>
            {actions != null && (
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexShrink: 0, flexWrap: 'wrap' }}>
                {actions}
              </Stack>
            )}
          </Stack>
        </Box>
      )}
      {!disableHeaderDivider && hasHeader && <Divider />}
      <CardContent
        sx={{
          px: { xs: 2, sm: 3 },
          py: hasHeader ? 2.5 : 3,
          '&:last-child': { pb: hasHeader ? 2.5 : 3 },
          ...contentSx,
        }}
      >
        {children}
      </CardContent>
    </Card>
  )
}

export function RecordRow({
  leading,
  title,
  subtitle,
  chips,
  actions,
  onClick,
  sx,
}: {
  leading?: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  chips?: ReactNode
  actions?: ReactNode
  onClick?: () => void
  sx?: SxProps<Theme>
}) {
  return (
    <Box
      onClick={onClick}
      sx={{
        display: 'flex',
        alignItems: { xs: 'flex-start', sm: 'center' },
        gap: 1.5,
        px: { xs: 1.75, sm: 2 },
        py: 1.75,
        borderRadius: '14px',
        border: '1px solid #eef1f6',
        bgcolor: '#ffffff',
        cursor: onClick ? 'pointer' : undefined,
        transition: 'border-color 0.16s ease, box-shadow 0.16s ease, transform 0.16s ease',
        '&:hover': onClick
          ? {
              borderColor: '#c7d2fe',
              boxShadow: '0 10px 24px -18px rgba(47, 78, 203, 0.35)',
              transform: 'translateY(-1px)',
            }
          : { borderColor: '#e4e7ec' },
        ...sx,
      }}
    >
      {leading}
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', minWidth: 0 }}>
          <Typography
            variant="body2"
            component="div"
            sx={{ fontWeight: 750, color: '#101828', fontSize: '0.88rem', minWidth: 0 }}
          >
            {title}
          </Typography>
          {chips}
        </Stack>
        {subtitle != null && (
          <Box
            component="div"
            sx={{ mt: 0.55, color: '#667085', fontSize: '0.8rem', lineHeight: 1.55 }}
          >
            {subtitle}
          </Box>
        )}
      </Box>
      {actions && <Box sx={{ flexShrink: 0 }}>{actions}</Box>}
    </Box>
  )
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'primary',
  onClick,
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
  icon?: ReactNode
  tone?: 'primary' | 'success' | 'warning' | 'info' | 'error' | 'neutral'
  onClick?: () => void
}) {
  const tones: Record<typeof tone, { fg: string; bg: string; ring: string; glow: string }> = {
    primary: { fg: '#2f4ecb', bg: '#eef2ff', ring: '#d3ddfb', glow: 'rgba(47, 78, 203, 0.12)' },
    success: { fg: '#047857', bg: '#ecfdf5', ring: '#b7ead5', glow: 'rgba(16, 185, 129, 0.12)' },
    warning: { fg: '#b54708', bg: '#fffaeb', ring: '#fedf89', glow: 'rgba(245, 158, 11, 0.14)' },
    info: { fg: '#0369a1', bg: '#f0f9ff', ring: '#bae6fd', glow: 'rgba(14, 165, 233, 0.12)' },
    error: { fg: '#b42318', bg: '#fef3f2', ring: '#fecdca', glow: 'rgba(239, 68, 68, 0.10)' },
    neutral: { fg: '#475467', bg: '#f8fafc', ring: '#e4e7ec', glow: 'rgba(148, 163, 184, 0.10)' },
  }
  const palette = tones[tone]

  return (
    <Card
      variant="outlined"
      onClick={onClick}
      sx={{
        height: '100%',
        position: 'relative',
        overflow: 'hidden',
        cursor: onClick ? 'pointer' : undefined,
        '&::before': {
          content: '""',
          position: 'absolute',
          inset: '0 auto auto 0',
          width: '100%',
          height: 3,
          background: `linear-gradient(90deg, ${palette.fg}, transparent)`,
          opacity: 0.85,
        },
        '&:hover': onClick
          ? {
              borderColor: palette.ring,
              boxShadow: `0 16px 34px -20px ${palette.glow}, 0 4px 10px -6px rgba(16, 24, 40, 0.12)`,
              transform: 'translateY(-2px)',
            }
          : undefined,
      }}
    >
      <CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }}>
        <Stack direction="row" sx={{ alignItems: 'flex-start', justifyContent: 'space-between', gap: 1.5 }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography
              variant="caption"
              sx={{
                display: 'block',
                fontWeight: 700,
                letterSpacing: '0.07em',
                textTransform: 'uppercase',
                color: 'text.secondary',
                fontSize: '0.68rem',
              }}
            >
              {label}
            </Typography>
            <Typography
              variant="h4"
              component="div"
              sx={{
                fontFamily: DISPLAY_FONT,
                fontSize: { xs: '1.65rem', sm: '1.8rem' },
                fontWeight: 800,
                mt: 0.7,
                lineHeight: 1.05,
                letterSpacing: '-0.035em',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {value}
            </Typography>
            {hint != null && (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.8, fontSize: '0.75rem', lineHeight: 1.4 }}>
                {hint}
              </Typography>
            )}
          </Box>
          {icon && (
            <Box
              sx={{
                width: 42,
                height: 42,
                borderRadius: '13px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: palette.fg,
                bgcolor: palette.bg,
                border: `1px solid ${palette.ring}`,
                boxShadow: `inset 0 1px 0 rgba(255,255,255,0.75), 0 8px 18px -12px ${palette.glow}`,
                flexShrink: 0,
              }}
            >
              {icon}
            </Box>
          )}
        </Stack>
        {onClick && (
          <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'flex-end', mt: 1.5 }}>
            <ChevronRightOutlinedIcon sx={{ fontSize: 16, color: '#98a2b3' }} />
          </Stack>
        )}
      </CardContent>
    </Card>
  )
}

const STATUS_TONES: Record<string, { color: ChipProps['color']; label?: string }> = {
  ACTIVE: { color: 'success' },
  APPROVED: { color: 'success' },
  ACCEPTED: { color: 'success' },
  ELIGIBLE: { color: 'success' },
  PAID: { color: 'success' },
  SUCCEEDED: { color: 'success' },
  CLOSED: { color: 'success' },
  COMPLETED: { color: 'success' },
  SETTLED: { color: 'success' },
  RESOLVED: { color: 'success' },
  VERIFIED: { color: 'success' },
  IN_PROGRESS: { color: 'info' },
  RUNNING: { color: 'info' },
  FINDINGS_RECORDED: { color: 'info' },
  QUOTED: { color: 'info' },
  PROCESSING: { color: 'info' },
  UNDER_REVIEW: { color: 'info' },
  REQUESTED: { color: 'info' },
  ACCRUED: { color: 'info' },
  PARTIALLY_APPROVED: { color: 'info' },
  PENDING: { color: 'warning' },
  IN_REVIEW: { color: 'warning' },
  SUBMITTED: { color: 'warning' },
  OPEN: { color: 'warning' },
  REVERSED: { color: 'warning' },
  FLAGGED: { color: 'warning' },
  DRAFT: { color: 'default' },
  SKIPPED: { color: 'default' },
  EXPIRED: { color: 'default' },
  LAPSED: { color: 'default' },
  RENEWED: { color: 'default' },
  CANCELLED: { color: 'default' },
  CANCELED: { color: 'default' },
  RETIRED: { color: 'default' },
  DENIED: { color: 'default' },
  WITHDRAWN: { color: 'default' },
  REJECTED: { color: 'error' },
  DECLINED: { color: 'error' },
  FAILED: { color: 'error' },
  SUSPENDED: { color: 'error' },
}

const SOFT_TONES: Record<NonNullable<ChipProps['color']>, { fg: string; bg: string; bd: string; dot: string }> = {
  success: { fg: '#067647', bg: '#ecfdf5', bd: '#a7f0d3', dot: '#12b76a' },
  warning: { fg: '#b54708', bg: '#fffaeb', bd: '#fedf89', dot: '#f79009' },
  error: { fg: '#b42318', bg: '#fef3f2', bd: '#fecdca', dot: '#f04438' },
  info: { fg: '#0369a1', bg: '#f0f9ff', bd: '#b9e6fe', dot: '#0ba5ec' },
  primary: { fg: '#1e318f', bg: '#eef2ff', bd: '#c7d2fe', dot: '#2f4ecb' },
  secondary: { fg: '#0f766e', bg: '#f0fdfa', bd: '#99f6e4', dot: '#0f766e' },
  default: { fg: '#475467', bg: '#f8fafc', bd: '#e4e7ec', dot: '#98a2b3' },
}

export function StatusChip({ status, size = 'small' }: { status: string; size?: 'small' | 'medium' }) {
  const tone = STATUS_TONES[status.toUpperCase()] ?? { color: 'default' as const }
  /* v8 ignore next -- every STATUS_TONES entry and the fallback define color */
  const soft = SOFT_TONES[tone.color ?? 'default']
  const label = status
    .toLowerCase()
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
  return (
    <Chip
      size={size}
      label={
        <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.7 }}>
          <Box
            component="span"
            sx={{
              width: size === 'small' ? 6 : 7,
              height: size === 'small' ? 6 : 7,
              borderRadius: '50%',
              bgcolor: soft.dot,
              boxShadow: `0 0 0 3px ${soft.bg}`,
            }}
          />
          {label}
        </Box>
      }
      sx={{
        color: soft.fg,
        bgcolor: soft.bg,
        border: `1px solid ${soft.bd}`,
        fontWeight: 650,
        '& .MuiChip-label': { px: 1.1 },
      }}
    />
  )
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string
  description?: string
  action?: ReactNode
  icon?: ReactNode
}) {
  return (
    <Stack
      spacing={1.75}
      sx={{
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        py: { xs: 4, sm: 6 },
        px: 2,
        borderRadius: '16px',
        border: '1.5px dashed #d8deea',
        background: 'linear-gradient(180deg, #fbfcfe 0%, #f7f9fc 100%)',
      }}
    >
      <Box
        sx={{
          width: 58,
          height: 58,
          borderRadius: '18px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#667085',
          bgcolor: '#eef2f7',
          border: '1px solid #e2e8f0',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.8)',
        }}
      >
        {icon ?? <InboxOutlinedIcon sx={{ fontSize: 27 }} />}
      </Box>
      <Box>
        <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#101828' }}>
          {title}
        </Typography>
        {description && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, maxWidth: 430, lineHeight: 1.55 }}>
            {description}
          </Typography>
        )}
      </Box>
      {action}
    </Stack>
  )
}

export function AsyncState({
  isPending,
  isError,
  error,
  isEmpty,
  emptyTitle = 'Nothing here yet',
  emptyDescription,
  children,
}: {
  isPending?: boolean
  isError?: boolean
  error?: unknown
  isEmpty?: boolean
  emptyTitle?: string
  emptyDescription?: string
  children: ReactNode
}) {
  if (isPending) {
    return (
      <Stack spacing={1.5} sx={{ py: 1.5 }} aria-label="Loading content">
        <Skeleton variant="rounded" height={18} width="52%" />
        <Skeleton variant="rounded" height={14} width="82%" />
        <Skeleton variant="rounded" height={14} width="68%" />
        <Skeleton variant="rounded" height={14} width="74%" />
      </Stack>
    )
  }
  if (isError) {
    return (
      <Alert severity="error" icon={<ErrorOutlinedIcon fontSize="inherit" />} sx={{ alignItems: 'flex-start' }}>
        {(error as Error | null)?.message ?? 'Something went wrong while loading this view.'}
      </Alert>
    )
  }
  if (isEmpty) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />
  }
  return <>{children}</>
}

export function PageHeader({
  title,
  subtitle,
  actions,
  eyebrow,
}: {
  title: string
  subtitle?: string
  actions?: ReactNode
  eyebrow?: string
}) {
  return (
    <Stack
      direction={{ xs: 'column', sm: 'row' }}
      spacing={2}
      sx={{ justifyContent: 'space-between', alignItems: { sm: 'flex-end' } }}
    >
      <Box>
        {eyebrow && (
          <Typography
            variant="caption"
            sx={{
              display: 'block',
              fontWeight: 700,
              letterSpacing: '0.09em',
              textTransform: 'uppercase',
              color: 'primary.main',
              mb: 0.6,
            }}
          >
            {eyebrow}
          </Typography>
        )}
        <Typography
          variant="h4"
          component="h1"
          sx={{ fontWeight: 800, letterSpacing: '-0.035em', fontSize: { xs: '1.75rem', md: '2rem' } }}
        >
          {title}
        </Typography>
        {subtitle && (
          <Typography variant="body1" color="text.secondary" sx={{ mt: 0.75, maxWidth: 760, lineHeight: 1.6 }}>
            {subtitle}
          </Typography>
        )}
      </Box>
      {actions && <Stack direction="row" spacing={1}>{actions}</Stack>}
    </Stack>
  )
}
