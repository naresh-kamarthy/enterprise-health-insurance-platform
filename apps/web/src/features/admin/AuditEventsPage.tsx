import {
  Box,
  Chip,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import type { ChipProps } from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useAuthStore } from '../auth/authStore'
import { AppShell } from '@/app/shell/AppShell'
import { formatDateTimeIN } from '@/shared/lib/format'
import { hasAnyRole } from '@/app/shell/navigation'
import { AsyncState, RecordRow, SectionCard } from '@/shared/components/ui'
import { fetchAdminPing, fetchAuditEvents } from './api'

type EventColor = NonNullable<ChipProps['color']>

function eventColor(type: string): EventColor {
  const value = type.toLowerCase()
  if (/fail|reject|deny|invalid|error|revoke/.test(value)) return 'error'
  if (/login|logout|auth|mfa|password|token|session|verify/.test(value)) return 'info'
  if (/approve|invite|provision|role|user|admin/.test(value)) return 'primary'
  if (/claim|payment|finance|commission/.test(value)) return 'warning'
  return 'default'
}

const EVENT_ACCENT: Record<EventColor, string> = {
  error: '#dc2626',
  warning: '#d97706',
  info: '#2563eb',
  primary: '#2f4ecb',
  success: '#16a34a',
  secondary: '#64748b',
  default: '#94a3b8',
}

function metadataSummary(metadata: Record<string, unknown>): string | null {
  const entries = Object.entries(metadata).filter(
    ([, value]) => value !== null && value !== undefined && value !== '',
  )
  if (entries.length === 0) return null
  return entries
    .slice(0, 4)
    .map(([key, value]) => `${key}: ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`)
    .join(' · ')
}

export function AuditEventsPage() {
  const principal = useAuthStore((state) => state.principal)
  const isAdmin = hasAnyRole(principal, ['PLATFORM_ADMIN'])
  const [filterText, setFilterText] = useState('')

  const pingQuery = useQuery({
    queryKey: ['admin', 'ping'],
    queryFn: fetchAdminPing,
    enabled: isAdmin,
  })

  const auditQuery = useQuery({
    queryKey: ['admin', 'audit-events'],
    queryFn: fetchAuditEvents,
  })

  const allEvents = auditQuery.data ?? []
  const events = allEvents.filter((event) => {
    const q = filterText.trim().toLowerCase()
    if (!q) return true
    return (
      event.type.toLowerCase().includes(q) ||
      (event.subject ?? '').toLowerCase().includes(q)
    )
  })

  return (
    <AppShell>
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        spacing={2}
        sx={{ alignItems: { md: 'center' }, mb: 2, pt: { xs: 2, md: 3 } }}
      >
        <TextField
          size="small"
          label="Filter events"
          placeholder="Event type or subject…"
          value={filterText}
          onChange={(event) => setFilterText(event.target.value)}
          sx={{ minWidth: { xs: '100%', sm: 300 } }}
        />
        <Box sx={{ flex: 1 }} />
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <Chip
            size="small"
            color="default"
            variant="outlined"
            label={`${events.length} shown`}
          />
          {isAdmin && pingQuery.data ? (
            <Chip size="small" color="success" label="Admin Gateway: OK" />
          ) : null}
        </Stack>
      </Stack>

      <SectionCard
        title="Security event stream"
        subtitle="Identity and security activity across the platform — newest first."
        sx={{ mb: 2 }}
      >
          <AsyncState
            isPending={auditQuery.isPending}
            isError={auditQuery.isError}
            error={auditQuery.error}
            isEmpty={auditQuery.data !== undefined && events.length === 0}
            emptyTitle="No matching audit events"
            emptyDescription="Try a different filter or wait for new security activity."
          >
            <Box
              sx={{
                height: { xs: 'auto', md: 560 },
                maxHeight: { xs: 560, md: 'none' },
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
              <Stack spacing={1.25}>
                {events.map((event) => {
                  const meta = metadataSummary(event.metadata)
                  return (
                    <RecordRow
                      key={event.id}
                      leading={
                        <Box
                          sx={{
                            width: 8,
                            height: 44,
                            borderRadius: '4px',
                            bgcolor: EVENT_ACCENT[eventColor(event.type)],
                            alignSelf: 'center',
                            flexShrink: 0,
                          }}
                        />
                      }
                      title={event.subject ?? 'anonymous'}
                      chips={
                        <>
                          <Chip
                            size="small"
                            color={eventColor(event.type)}
                            label={event.type.replace(/[._-]+/g, ' ').toUpperCase()}
                            sx={{ fontWeight: 700 }}
                          />
                          {meta ? (
                            <Typography
                              variant="caption"
                              color="text.secondary"
                              sx={{ alignSelf: 'center', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                            >
                              {meta}
                            </Typography>
                          ) : null}
                        </>
                      }
                      subtitle={formatDateTimeIN(event.occurredAt)}
                    />
                  )
                })}
              </Stack>
            </Box>
          </AsyncState>
      </SectionCard>
    </AppShell>
  )
}
