import {
  Alert,
  Box,
  Checkbox,
  Chip,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Typography,
} from '@mui/material'
import { type UnderwritingCase, type UnderwritingCaseStatus } from '@ehim/contracts'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Suspense, useMemo, useState } from 'react'
import { useAuthStore } from '../auth/authStore'
import { AppShell } from '@/app/shell/AppShell'
import { formatDateTimeIN, formatINRFromPaise, coverageTypeLabel } from '@/shared/lib/format'
import { hasAnyRole } from '@/app/shell/navigation'
import { listUnderwritingCases } from './api'
import { fetchMemberDirectory } from '../members/api'
import { fetchProducts } from '../products/api'
import { fetchUserDirectory } from '../auth/api'
import { lazyNamed } from '@/shared/lib/lazyNamed'
import {
  coveredMembersLabel,
  shortId,
  STATUS_OPTIONS,
  UNDERWRITING_ACT_ROLES,
  UNDERWRITING_VIEW_ROLES,
  userLabel,
} from './underwritingUi'
import { RecordRow, SectionCard, StatusChip } from '@/shared/components/ui'

// The case detail carries the decision dialog + RHF form; load it only when a
// case row is selected.
const CaseDetail = lazyNamed<{
  underwritingCase: UnderwritingCase
  canAct: boolean
  subject: string | undefined
  memberNameById: Map<string, string>
  productNameById: Map<string, string>
  userNameById: Map<string, string>
  onUpdated: (next: UnderwritingCase) => void
}>(() => import('./CaseDetail'), 'CaseDetail')

export function UnderwritingPage() {
  const principal = useAuthStore((state) => state.principal)
  const queryClient = useQueryClient()
  const [statusFilter, setStatusFilter] = useState<UnderwritingCaseStatus | ''>('')
  const [assignedToMe, setAssignedToMe] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const canView = hasAnyRole(principal, UNDERWRITING_VIEW_ROLES)
  const canAct = hasAnyRole(principal, UNDERWRITING_ACT_ROLES)

  const listQuery = useQuery({
    queryKey: ['underwriting-cases', statusFilter, assignedToMe],
    queryFn: () =>
      listUnderwritingCases({
        status: statusFilter || undefined,
        assignedToMe: assignedToMe || undefined,
      }),
    enabled: canView,
  })

  const cases = useMemo(() => listQuery.data ?? [], [listQuery.data])
  // Work-queue ordering: undecided cases first, newest on top.
  const sortedCases = useMemo(() => {
    const rank = (status: UnderwritingCaseStatus) =>
      status === 'PENDING' ? 0 : status === 'UNDER_REVIEW' ? 1 : status === 'APPROVED' ? 2 : 3
    return [...cases].sort(
      (a, b) => rank(a.status) - rank(b.status) || b.createdAt.localeCompare(a.createdAt),
    )
  }, [cases])
  const selected = cases.find((item) => item.id === selectedId) ?? null

  const memberIds = useMemo(
    () => [...new Set(cases.map((item) => item.memberId))],
    [cases],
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
  const memberNameById = useMemo(
    () =>
      new Map(
        (memberDirectoryQuery.data ?? []).map((member) => [member.id, member.fullName]),
      ),
    [memberDirectoryQuery.data],
  )

  const productsQuery = useQuery({
    queryKey: ['products', 'ALL'],
    queryFn: () => fetchProducts('ALL'),
    enabled: canView,
  })
  const productNameById = useMemo(
    () =>
      new Map((productsQuery.data ?? []).map((product) => [product.id, product.name])),
    [productsQuery.data],
  )

  const userDirectoryQuery = useQuery({
    queryKey: ['user-directory'],
    queryFn: fetchUserDirectory,
    enabled: canView,
  })
  const userNameById = useMemo(
    () => new Map((userDirectoryQuery.data ?? []).map((user) => [user.id, user.displayName])),
    [userDirectoryQuery.data],
  )

  if (!canView) {
    return (
      <AppShell title="Underwriting" subtitle="Restricted workspace.">
        <Alert severity="warning">
          Your role does not have access to the underwriting workspace.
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
                onChange={(e) => setStatusFilter(e.target.value as UnderwritingCaseStatus | '')}
              >
                {STATUS_OPTIONS.map((s) => (
                  <MenuItem key={s || 'all'} value={s}>
                    {s || 'All'}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControlLabel
              control={
                <Checkbox
                  checked={assignedToMe}
                  onChange={(e) => setAssignedToMe(e.target.checked)}
                />
              }
              label="Assigned to me"
            />
      </Stack>

      {listQuery.isError ? (
        <Alert severity="error" sx={{ mb: 2 }}>
          {(listQuery.error as Error).message}
        </Alert>
      ) : null}

      <SectionCard
        title="Case queue"
        subtitle="Applications referred for review — undecided cases are listed first."
        actions={
          <Chip
            size="small"
            color="primary"
            variant="outlined"
            label={`${sortedCases.filter((c) => c.status === 'PENDING' || c.status === 'UNDER_REVIEW').length} awaiting decision`}
            sx={{ fontWeight: 700 }}
          />
        }
        sx={{ mb: 2 }}
      >
        {listQuery.isPending ? (
          <Typography variant="body2" color="text.secondary">
            Loading underwriting cases…
          </Typography>
        ) : sortedCases.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            No underwriting cases match the current filters.
          </Typography>
        ) : (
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
              {sortedCases.map((item) => (
                <RecordRow
                  key={item.id}
                  title={
                    item.memberName ??
                    memberNameById.get(item.memberId) ??
                    shortId(item.memberId)
                  }
                  chips={
                    <>
                      <StatusChip status={item.status} />
                      <Chip
                        size="small"
                        variant="outlined"
                        label={coverageTypeLabel(item.coverageType)}
                      />
                    </>
                  }
                  subtitle={`${item.productName ?? productNameById.get(item.productId) ?? item.productId} · ${coveredMembersLabel(item)} · ${
                    item.assignedToName ??
                    userLabel(item.assignedTo, principal?.subject, userNameById)
                  } · received ${formatDateTimeIN(item.createdAt)}`}
                  actions={
                    <Typography
                      sx={{
                        fontFamily: '"Sora", Inter, sans-serif',
                        fontWeight: 700,
                        fontSize: '0.95rem',
                        color: '#101828',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {formatINRFromPaise(item.totalPremiumPaise)}
                    </Typography>
                  }
                  onClick={() => setSelectedId(item.id)}
                  sx={
                    item.id === selectedId
                      ? {
                          borderColor: '#2f4ecb',
                          boxShadow: '0 0 0 3px rgba(47,78,203,0.12)',
                        }
                      : undefined
                  }
                />
              ))}
            </Stack>
          </Box>
        )}
      </SectionCard>

      {selected ? (
        <Suspense fallback={null}>
          <CaseDetail
            key={selected.id}
            underwritingCase={selected}
            canAct={canAct}
            subject={principal?.subject}
            memberNameById={memberNameById}
            productNameById={productNameById}
            userNameById={userNameById}
            onUpdated={(next) => {
              queryClient.setQueryData<UnderwritingCase[]>(
                ['underwriting-cases', statusFilter, assignedToMe],
                (current) =>
                  current?.map((item) => (item.id === next.id ? next : item)) ?? [next],
              )
              void queryClient.invalidateQueries({ queryKey: ['underwriting-cases'] })
            }}
          />
        </Suspense>
      ) : null}
    </AppShell>
  )
}
