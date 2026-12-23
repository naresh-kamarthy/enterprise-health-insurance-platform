import {
  type ClaimSignal,
  type Investigation,
  type InvestigationStatus,
  type InvestigationSubjectType,
} from '@ehim/contracts'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Suspense, useMemo, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material'
import { useAuthStore } from '../auth/authStore'
import { AppShell } from '@/app/shell/AppShell'
import { formatDateTimeIN } from '@/shared/lib/format'
import { hasAnyRole } from '@/app/shell/navigation'
import { listInvestigations } from './api'
import { fetchMemberDirectory } from '../members/api'
import { fetchMyClaims, fetchMyPriorAuthorizations } from '../claims/api'
import { fetchProviders } from '../providers/api'
import { fetchUserDirectory } from '../auth/api'
import { lazyNamed } from '@/shared/lib/lazyNamed'
import {
  actorLabel,
  INVESTIGATION_ACT_ROLES,
  INVESTIGATION_VIEW_ROLES,
  STATUS_OPTIONS,
  SUBJECT_OPTIONS,
  shortId,
} from './investigationUi'
import { SectionCard, StatusChip, RecordRow } from '@/shared/components/ui'

// The detail view and create dialog carry their own mutation + validation
// logic; load them only when an investigation is opened or created.
const InvestigationDetail = lazyNamed<{
  investigation: Investigation
  memberName?: string
  subjectLabel?: string
  providerName?: string
  viewerSubject?: string
  userNameById?: Map<string, string>
  subjectSignals?: ClaimSignal[]
  canAct: boolean
  embedded?: boolean
  onUpdated: (next: Investigation) => void
}>(() => import('./InvestigationDetail'), 'InvestigationDetail')
const CreateInvestigationDialog = lazyNamed<{
  open: boolean
  onClose: () => void
  subjectOptionsByType: Record<InvestigationSubjectType, { id: string; label: string }[]>
  subjectsLoading: boolean
  onCreated: (id: string) => void
}>(() => import('./CreateInvestigationDialog'), 'CreateInvestigationDialog')

export function InvestigationsPage() {
  const principal = useAuthStore((state) => state.principal)
  const canView = hasAnyRole(principal, INVESTIGATION_VIEW_ROLES)
  const canAct = hasAnyRole(principal, INVESTIGATION_ACT_ROLES)
  const isUnderwriter =
    hasAnyRole(principal, ['UNDERWRITER']) && !hasAnyRole(principal, ['PLATFORM_ADMIN'])
  const isClaimsAnalyst =
    hasAnyRole(principal, ['CLAIMS_ANALYST']) && !hasAnyRole(principal, ['PLATFORM_ADMIN'])
  const queryClient = useQueryClient()

  const [statusFilter, setStatusFilter] = useState<InvestigationStatus | ''>('')
  const [subjectFilter, setSubjectFilter] = useState<InvestigationSubjectType | ''>('')
  const [assignedToMe, setAssignedToMe] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)

  const listQuery = useQuery({
    queryKey: ['investigations', statusFilter, subjectFilter, assignedToMe],
    queryFn: () =>
      listInvestigations({
        limit: 100,
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(subjectFilter ? { subjectType: subjectFilter } : {}),
        ...(assignedToMe ? { assignedToMe: true } : {}),
      }),
    enabled: canView,
  })

  const investigations = useMemo(() => listQuery.data ?? [], [listQuery.data])
  const selected = investigations.find((item) => item.id === selectedId) ?? null

  const memberIds = useMemo(
    () => [...new Set((listQuery.data ?? []).map((item) => item.memberId))],
    [listQuery.data],
  )
  const memberDirectoryQuery = useQuery({
    queryKey: ['members', 'lookup', memberIds],
    queryFn: async () => {
      const chunks: string[][] = []
      for (let i = 0; i < memberIds.length; i += 50) {
        chunks.push(memberIds.slice(i, i + 50))
      }
      const results = await Promise.all(chunks.map((ids) => fetchMemberDirectory(ids)))
      return results.flat()
    },
    enabled: canView && memberIds.length > 0,
  })
  const memberNameById = new Map(
    (memberDirectoryQuery.data ?? []).map((member) => [member.id, member.fullName]),
  )

  const claimsQuery = useQuery({
    queryKey: ['claims', 'investigation-subjects'],
    queryFn: fetchMyClaims,
    enabled: canView,
  })
  const priorAuthorizationsQuery = useQuery({
    queryKey: ['prior-authorizations', 'investigation-subjects'],
    queryFn: fetchMyPriorAuthorizations,
    enabled: canView,
  })
  const providersQuery = useQuery({
    queryKey: ['providers', 'investigations'],
    queryFn: () => fetchProviders('ALL'),
    enabled: canView,
  })
  const userDirectoryQuery = useQuery({
    queryKey: ['user-directory'],
    queryFn: fetchUserDirectory,
    enabled: canView,
  })

  const takenSubjects = useMemo(
    () =>
      new Set(
        investigations
          .filter((item) => item.status !== 'CLOSED')
          .map((item) => `${item.subjectType}:${item.subjectId}`),
      ),
    [investigations],
  )

  const subjectOptionsByType = useMemo(() => {
    const build = (
      subjectType: InvestigationSubjectType,
      records: { id: string; reference: string; status: string; createdAt: string }[],
    ) =>
      records
        .filter((record) => !takenSubjects.has(`${subjectType}:${record.id}`))
        .map((record) => ({
          id: record.id,
          label: `${record.reference} · ${record.status} · ${formatDateTimeIN(record.createdAt)}`,
        }))
    return {
      CLAIM: build('CLAIM', claimsQuery.data ?? []),
      PRIOR_AUTHORIZATION: build('PRIOR_AUTHORIZATION', priorAuthorizationsQuery.data ?? []),
    }
  }, [claimsQuery.data, priorAuthorizationsQuery.data, takenSubjects])

  const subjectLabelByKey = useMemo(() => {
    const labels = new Map<string, string>()
    for (const claim of claimsQuery.data ?? []) labels.set(`CLAIM:${claim.id}`, claim.reference)
    for (const pa of priorAuthorizationsQuery.data ?? []) {
      labels.set(`PRIOR_AUTHORIZATION:${pa.id}`, pa.reference)
    }
    return labels
  }, [claimsQuery.data, priorAuthorizationsQuery.data])

  const subjectSignals = useMemo(() => {
    if (!selected || selected.subjectType !== 'CLAIM') return []
    return (
      claimsQuery.data?.find((claim) => claim.id === selected.subjectId)?.signals ?? []
    )
  }, [selected, claimsQuery.data])

  const providerNameById = useMemo(
    () => new Map((providersQuery.data ?? []).map((provider) => [provider.id, provider.name])),
    [providersQuery.data],
  )
  const userNameById = useMemo(
    () => new Map((userDirectoryQuery.data ?? []).map((user) => [user.id, user.displayName])),
    [userDirectoryQuery.data],
  )

  if (!canView) {
    return (
      <AppShell title="Investigations" subtitle="Restricted workspace.">
        <Alert severity="warning">
          Your role does not have access to the investigations workspace.
        </Alert>
      </AppShell>
    )
  }

  return (
    <AppShell>
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        spacing={2}
        sx={{
          alignItems: { md: 'center' },
          mb: 2,
          pt: { xs: 2, md: 3 },
        }}
      >
            <FormControl size="small" sx={{ minWidth: 200 }}>
              <InputLabel>Status</InputLabel>
              <Select
                label="Status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as InvestigationStatus | '')}
              >
                {STATUS_OPTIONS.map((s) => (
                  <MenuItem key={s || 'all'} value={s}>
                    {s || 'All'}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl size="small" sx={{ minWidth: 200 }}>
              <InputLabel>Subject</InputLabel>
              <Select
                label="Subject"
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value as InvestigationSubjectType | '')}
              >
                {SUBJECT_OPTIONS.map((s) => (
                  <MenuItem key={s || 'all'} value={s}>
                    {s || 'All'}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            {canAct ? (
              <FormControlLabel
                control={
                  <Checkbox
                    checked={assignedToMe}
                    onChange={(e) => setAssignedToMe(e.target.checked)}
                  />
                }
                label="Assigned to me"
              />
            ) : null}
            <Box sx={{ flex: 1 }} />
            {(isUnderwriter || isClaimsAnalyst) && !listQuery.isPending ? (
              <Chip
                size="small"
                color="primary"
                variant="outlined"
                label={`${investigations.length} shown`}
                sx={{ fontWeight: 700, alignSelf: 'center' }}
              />
            ) : null}
            {canAct ? (
              <Button
                variant="contained"
                size="small"
                onClick={() => setCreateOpen(true)}
                sx={{ alignSelf: 'center' }}
              >
                New investigation
              </Button>
            ) : null}
      </Stack>

      {listQuery.isError ? (
        <Alert severity="error" sx={{ mb: 2 }}>
          {(listQuery.error as Error).message}
        </Alert>
      ) : null}

      <SectionCard
        title={isUnderwriter ? 'Investigation oversight' : 'Investigations'}
        subtitle={
          isUnderwriter
            ? 'Fraud and document-signal investigations across claims — read-only oversight.'
            : isClaimsAnalyst
              ? 'Fraud and document-signal investigations — findings, recommendations, and outcomes.'
              : undefined
        }
        sx={{ mb: 2 }}
      >
        {isUnderwriter || isClaimsAnalyst ? (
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
            {listQuery.isPending ? (
              <Typography variant="body2" color="text.secondary">
                Loading investigations…
              </Typography>
            ) : investigations.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                No investigations match the current filters.
              </Typography>
            ) : (
              <Stack spacing={1.25}>
                {investigations.map((item) => (
                  <RecordRow
                    key={item.id}
                    title={item.reference}
                    chips={
                      <>
                        <Chip size="small" variant="outlined" label={item.subjectType.replace(/_/g, ' ')} />
                        <StatusChip status={item.status} />
                        {item.recommendation !== 'NONE' ? (
                          <Chip
                            size="small"
                            variant="outlined"
                            color={
                              item.recommendation === 'CLEARED'
                                ? 'success'
                                : item.recommendation === 'ESCALATE' ||
                                    item.recommendation === 'SUSPICIOUS_ACTIVITY'
                                  ? 'error'
                                  : 'warning'
                            }
                            label={item.recommendation.replace(/_/g, ' ')}
                          />
                        ) : null}
                      </>
                    }
                    subtitle={`${memberNameById.get(item.memberId) ?? 'Unknown member'} · ${
                      subjectLabelByKey.get(`${item.subjectType}:${item.subjectId}`) ??
                      shortId(item.subjectId)
                    } · ${item.recommendation.replace(/_/g, ' ').toLowerCase()}${
                      item.assignedTo
                        ? ` · ${actorLabel(item.assignedTo, principal?.subject, userNameById)}`
                        : ''
                    } · updated ${formatDateTimeIN(item.updatedAt)}`}
                    onClick={() => setSelectedId(item.id)}
                  />
                ))}
              </Stack>
            )}
          </Box>
        ) : (
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Reference</TableCell>
              <TableCell>Subject</TableCell>
              <TableCell>Member</TableCell>
              <TableCell>Status</TableCell>
              <TableCell>Recommendation</TableCell>
              <TableCell>Assigned to</TableCell>
              <TableCell>Updated</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {investigations.map((item) => (
              <TableRow
                key={item.id}
                hover
                selected={item.id === selectedId}
                onClick={() => setSelectedId(item.id)}
                sx={{ cursor: 'pointer' }}
              >
                <TableCell>{item.reference}</TableCell>
                <TableCell>
                  {item.subjectType}
                  <Typography variant="caption" sx={{ display: 'block' }} color="text.secondary">
                    {subjectLabelByKey.get(`${item.subjectType}:${item.subjectId}`) ??
                      shortId(item.subjectId)}
                  </Typography>
                </TableCell>
                <TableCell>{memberNameById.get(item.memberId) ?? '—'}</TableCell>
                <TableCell>
                  <StatusChip status={item.status} />
                </TableCell>
                <TableCell>{item.recommendation}</TableCell>
                <TableCell>
                  {item.assignedTo
                    ? actorLabel(item.assignedTo, principal?.subject, userNameById)
                    : '—'}
                </TableCell>
                <TableCell>{formatDateTimeIN(item.updatedAt)}</TableCell>
              </TableRow>
            ))}
            {investigations.length === 0 && !listQuery.isPending ? (
              <TableRow>
                <TableCell colSpan={7}>
                  <Typography variant="body2" color="text.secondary">
                    No investigations match the current filters.
                  </Typography>
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
        )}
      </SectionCard>

      <Dialog
        open={selected !== null}
        onClose={() => setSelectedId(null)}
        fullWidth
        maxWidth="md"
      >
        <DialogTitle sx={{ pr: 6 }}>
          {selected?.reference ?? 'Investigation'}
          <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 400, mt: 0.5 }}>
            {selected
              ? `${selected.subjectType.replace(/_/g, ' ')} ${
                  subjectLabelByKey.get(`${selected.subjectType}:${selected.subjectId}`) ??
                  shortId(selected.subjectId)
                } · member ${memberNameById.get(selected.memberId) ?? selected.memberId}${
                  selected.assignedTo
                    ? ` · assigned to ${actorLabel(selected.assignedTo, principal?.subject, userNameById)}`
                    : ' · unassigned'
                }`
              : 'Findings, recommendations, and status history for this investigation.'}
          </Typography>
        </DialogTitle>
        <DialogContent sx={{ overflowY: 'auto', maxHeight: '75vh' }}>
          {selected ? (
            <Suspense fallback={null}>
              <InvestigationDetail
                key={selected.id}
                investigation={selected}
                memberName={memberNameById.get(selected.memberId)}
                subjectLabel={subjectLabelByKey.get(`${selected.subjectType}:${selected.subjectId}`)}
                providerName={
                  selected.providerId ? providerNameById.get(selected.providerId) : undefined
                }
                viewerSubject={principal?.subject}
                userNameById={userNameById}
                subjectSignals={subjectSignals}
                canAct={canAct}
                embedded
                onUpdated={(next) => {
                  queryClient.setQueryData<Investigation[]>(
                    ['investigations', statusFilter, subjectFilter, assignedToMe],
                    (current) =>
                      current?.map((item) => (item.id === next.id ? next : item)) ??
                      /* v8 ignore next -- the list cache is always populated while a detail update can fire */
                      [next],
                  )
                  void queryClient.invalidateQueries({ queryKey: ['investigations'] })
                }}
              />
            </Suspense>
          ) : null}
        </DialogContent>
      </Dialog>

      {canAct ? (
        <Suspense fallback={null}>
          <CreateInvestigationDialog
            open={createOpen}
            onClose={() => setCreateOpen(false)}
            subjectOptionsByType={subjectOptionsByType}
            subjectsLoading={claimsQuery.isPending || priorAuthorizationsQuery.isPending}
            onCreated={(id) => setSelectedId(id)}
          />
        </Suspense>
      ) : null}
    </AppShell>
  )
}
