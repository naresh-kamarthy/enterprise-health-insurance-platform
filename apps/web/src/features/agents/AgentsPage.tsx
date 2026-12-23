import {
  type Agent,
  type AgentStatus,
} from '@ehim/contracts'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Suspense, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  FormControl,
  InputLabel,
  MenuItem,
  Pagination,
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
import { listAgents } from './api'
import { useUserNameById } from './agentHooks'
import { lazyNamed } from '@/shared/lib/lazyNamed'
import { SectionCard, StatusChip } from '@/shared/components/ui'

// Detail view, create dialog, and agent-role cards carry their own queries,
// forms, and schemas — load them only when the corresponding UI needs them.
const AgentDetail = lazyNamed<{
  agent: Agent
  canManage: boolean
  userNameById?: Map<string, string>
  onChanged: (next: Agent) => void
}>(() => import('./AgentDetail'), 'AgentDetail')
const CreateAgentDialog = lazyNamed<{
  open: boolean
  onClose: () => void
  onCreated: (agent: Agent) => void
}>(() => import('./CreateAgentDialog'), 'CreateAgentDialog')
const MyAgentCard = lazyNamed(() => import('./MyAgentCard'), 'MyAgentCard')
const MyCommissionsCard = lazyNamed(() => import('./MyCommissionsCard'), 'MyCommissionsCard')

const AGENT_READ_ROLES = ['PLATFORM_ADMIN'] as const
const AGENT_MANAGE_ROLES = ['PLATFORM_ADMIN'] as const

const AGENTS_PAGE_SIZE = 10

const STATUS_OPTIONS: readonly (AgentStatus | '')[] = [
  '',
  'PENDING',
  'ACTIVE',
  'SUSPENDED',
  'TERMINATED',
]

export function AgentsPage() {
  const principal = useAuthStore((state) => state.principal)
  const isAgent = hasAnyRole(principal, ['AGENT'])
  const canReadDirectory = hasAnyRole(principal, AGENT_READ_ROLES)
  const canManage = hasAnyRole(principal, AGENT_MANAGE_ROLES)
  const queryClient = useQueryClient()
  const userNameById = useUserNameById(canReadDirectory || isAgent)

  const [statusFilter, setStatusFilter] = useState<AgentStatus | ''>('')
  const [page, setPage] = useState(1)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)

  const listQuery = useQuery({
    queryKey: ['agents', 'list', statusFilter],
    queryFn: () =>
      listAgents({ limit: 200, ...(statusFilter ? { status: statusFilter } : {}) }),
    enabled: canReadDirectory,
  })

  const agents = listQuery.data ?? []
  const selected = agents.find((agent) => agent.id === selectedId) ?? null
  const pageCount = Math.max(1, Math.ceil(agents.length / AGENTS_PAGE_SIZE))
  const safePage = Math.min(page, pageCount)
  const pagedAgents = agents.slice(
    (safePage - 1) * AGENTS_PAGE_SIZE,
    safePage * AGENTS_PAGE_SIZE,
  )

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ['agents'] })

  // AGENT principals without directory read access see only their own profile.
  if (isAgent && !canReadDirectory) {
    return (
      <AppShell>
        <Stack spacing={3} sx={{ pt: { xs: 2, md: 3 } }}>
          <Suspense fallback={null}>
            <MyAgentCard />
            <MyCommissionsCard />
          </Suspense>
        </Stack>
      </AppShell>
    )
  }

  if (!canReadDirectory) {
    return (
      <AppShell title="Agent management" subtitle="Restricted workspace.">
        <Alert severity="warning">
          Your role does not have access to agent management.
        </Alert>
      </AppShell>
    )
  }

  return (
    <AppShell>
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        spacing={2}
        sx={{ alignItems: { md: 'center' }, mb: 2, pt: { xs: 2, md: 3 } }}
      >
        <FormControl size="small" sx={{ minWidth: 200 }}>
          <InputLabel>Status</InputLabel>
          <Select
            label="Status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as AgentStatus | '')
              setPage(1)
            }}
          >
            {STATUS_OPTIONS.map((s) => (
              <MenuItem key={s || 'all'} value={s}>
                {s || 'All'}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <Box sx={{ flex: 1 }} />
        {canManage ? (
          <Button variant="contained" onClick={() => setCreateOpen(true)} sx={{ alignSelf: 'center' }}>
            Register agent
          </Button>
        ) : null}
      </Stack>

      {listQuery.isError ? (
        <Alert severity="error" sx={{ mb: 2 }}>
          {(listQuery.error as Error).message}
        </Alert>
      ) : null}

      <SectionCard title="Agent directory" sx={{ mb: 2 }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Name</TableCell>
              <TableCell>Reference</TableCell>
              <TableCell>Status</TableCell>
              <TableCell>License</TableCell>
              <TableCell>Agency</TableCell>
              <TableCell>Members</TableCell>
              <TableCell>Updated</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {pagedAgents.map((agent) => (
              <TableRow
                key={agent.id}
                hover
                selected={agent.id === selectedId}
                onClick={() => setSelectedId(agent.id)}
                sx={{ cursor: 'pointer' }}
              >
                <TableCell>{agent.fullName}</TableCell>
                <TableCell>{agent.reference}</TableCell>
                <TableCell>
                  <StatusChip status={agent.status} />
                </TableCell>
                <TableCell>
                  {agent.licenseNumber}
                  {agent.licenseExpired ? (
                    <Typography component="span" variant="body2" color="error">
                      {' '}
                      (expired)
                    </Typography>
                  ) : null}
                </TableCell>
                <TableCell>{agent.agencyId ?? '—'}</TableCell>
                <TableCell>{agent.assignedMemberIds.length}</TableCell>
                <TableCell>{formatDateTimeIN(agent.updatedAt)}</TableCell>
              </TableRow>
            ))}
            {agents.length === 0 && !listQuery.isPending ? (
              <TableRow>
                <TableCell colSpan={7}>
                  <Typography variant="body2" color="text.secondary">
                    No agents found.
                  </Typography>
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
        {pageCount > 1 && (
          <Stack sx={{ alignItems: 'center', mt: 2 }}>
            <Pagination
              count={pageCount}
              page={safePage}
              onChange={(_event, value) => setPage(value)}
              color="primary"
              shape="rounded"
            />
          </Stack>
        )}
      </SectionCard>

      {selected ? (
        <Suspense fallback={null}>
          <AgentDetail
            key={selected.id}
            agent={selected}
            canManage={canManage}
            userNameById={userNameById}
            onChanged={(next) => {
              queryClient.setQueryData<Agent[]>(
                ['agents', 'list', statusFilter],
                (current) => current?.map((item) => (item.id === next.id ? next : item)) ?? [next],
              )
              void invalidate()
            }}
          />
        </Suspense>
      ) : null}

      {canManage ? (
        <Suspense fallback={null}>
          <CreateAgentDialog
            open={createOpen}
            onClose={() => setCreateOpen(false)}
            onCreated={(agent) => {
              setSelectedId(agent.id)
              void invalidate()
            }}
          />
        </Suspense>
      ) : null}
    </AppShell>
  )
}
