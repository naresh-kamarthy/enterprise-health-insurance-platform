import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  MenuItem,
  Pagination,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import type { AdminUser, AccountStatus } from '@ehim/contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Suspense, useState } from 'react'
import { AppShell } from '@/app/shell/AppShell'
import { RecordRow, SectionCard } from '@/shared/components/ui'
import {
  approveAdminUser,
  fetchAdminUsers,
  rejectAdminUser,
} from './api'
import { useToast } from '@/shared/components/toastContext'
import { lazyNamed } from '@/shared/lib/lazyNamed'

const ProvisionUserDialog = lazyNamed<{ open: boolean; onClose: () => void }>(
  () => import('./ProvisionUserDialog'),
  'ProvisionUserDialog',
)

const KycDocumentsDialog = lazyNamed<{ user: AdminUser | null; onClose: () => void }>(
  () => import('./KycDocumentsDialog'),
  'KycDocumentsDialog',
)

const USERS_PAGE_SIZE = 10

const STATUS_FILTER_OPTIONS: readonly (AccountStatus | '')[] = [
  '',
  'INVITED',
  'PENDING',
  'ACTIVE',
  'REJECTED',
]

const USER_STATUS_COLOR: Record<AccountStatus, 'success' | 'error' | 'info' | 'warning'> = {
  ACTIVE: 'success',
  REJECTED: 'error',
  INVITED: 'info',
  PENDING: 'warning',
}

function userInitials(name: string) {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}

export function AdminUsersPage() {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [rejectTarget, setRejectTarget] = useState<AdminUser | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [docsTarget, setDocsTarget] = useState<AdminUser | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<AccountStatus | ''>('')
  const [page, setPage] = useState(1)

  const usersQuery = useQuery({ queryKey: ['admin-users'], queryFn: fetchAdminUsers })

  const decisionMutation = useMutation({
    mutationFn: async ({ userId, decision, reason }: { userId: string; decision: 'approve' | 'reject'; reason?: string }) => {
      if (decision === 'approve') {
        await approveAdminUser(userId)
      } else {
        await rejectAdminUser(userId, reason)
      }
    },
    onSuccess: (_data, variables) => {
      toast.success(variables.decision === 'approve' ? 'Account approved.' : 'Account rejected.')
      setRejectTarget(null)
      setRejectReason('')
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] })
    },
    onError: (error) => toast.error((error as Error).message),
  })

  const users = usersQuery.data ?? []
  const term = search.trim().toLowerCase()
  const filteredUsers = users.filter((user) => {
    if (statusFilter && user.status !== statusFilter) return false
    if (!term) return true
    return (
      user.displayName.toLowerCase().includes(term) ||
      user.email.toLowerCase().includes(term)
    )
  })
  const pageCount = Math.max(1, Math.ceil(filteredUsers.length / USERS_PAGE_SIZE))
  const safePage = Math.min(page, pageCount)
  const pagedUsers = filteredUsers.slice(
    (safePage - 1) * USERS_PAGE_SIZE,
    safePage * USERS_PAGE_SIZE,
  )

  return (
    <AppShell>
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        spacing={2}
        sx={{ alignItems: { md: 'center' }, mb: 2, pt: { xs: 2, md: 3 } }}
      >
        <TextField
          size="small"
          label="Search users"
          placeholder="Name or email…"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value)
            setPage(1)
          }}
          sx={{ minWidth: { xs: '100%', sm: 260 } }}
        />
        <FormControl size="small" sx={{ minWidth: 160 }}>
          <InputLabel>Status</InputLabel>
          <Select
            label="Status"
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value as AccountStatus | '')
              setPage(1)
            }}
          >
            {STATUS_FILTER_OPTIONS.map((option) => (
              <MenuItem key={option || 'all'} value={option}>
                {option === '' ? 'All statuses' : option}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <Box sx={{ flex: 1 }} />
        <Button
          variant="contained"
          onClick={() => setDialogOpen(true)}
          sx={{ alignSelf: 'center' }}
        >
          Invite staff member
        </Button>
      </Stack>

      {usersQuery.isError ? (
        <Alert severity="error" sx={{ mb: 2 }}>
          {(usersQuery.error as Error).message}
        </Alert>
      ) : null}

      <SectionCard
        title="Accounts"
        subtitle={`${filteredUsers.length} of ${users.length} accounts`}
        sx={{ mb: 2 }}
      >
        {usersQuery.isPending ? (
          <Typography variant="body2" color="text.secondary">
            Loading accounts…
          </Typography>
        ) : filteredUsers.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            {users.length === 0
              ? 'No users found.'
              : 'No accounts match the current filters.'}
          </Typography>
        ) : (
          <>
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
                {pagedUsers.map((user) => (
                  <RecordRow
                    key={user.id}
                    leading={
                      <Avatar
                        sx={{
                          width: 36,
                          height: 36,
                          fontSize: '0.8rem',
                          fontWeight: 800,
                          bgcolor: '#eef2ff',
                          color: '#2f4ecb',
                          flexShrink: 0,
                        }}
                      >
                        {userInitials(user.displayName)}
                      </Avatar>
                    }
                    title={user.displayName}
                    chips={
                      <>
                        <Chip
                          size="small"
                          color={USER_STATUS_COLOR[user.status]}
                          label={user.status}
                          sx={{ fontWeight: 700 }}
                        />
                        {!user.emailVerified && (
                          <Chip
                            size="small"
                            variant="outlined"
                            color="warning"
                            label="Email unverified"
                          />
                        )}
                        {user.roles.slice(0, 2).map((role) => (
                          <Chip
                            key={role}
                            size="small"
                            variant="outlined"
                            label={role.replace(/_/g, ' ')}
                          />
                        ))}
                        {user.roles.length > 2 ? (
                          <Chip
                            size="small"
                            variant="outlined"
                            label={`+${user.roles.length - 2}`}
                          />
                        ) : null}
                      </>
                    }
                    subtitle={`${user.email} · MFA ${user.mfaEnabled ? 'enabled' : 'disabled'}`}
                    actions={
                      <Stack direction="row" spacing={0.75} sx={{ flexShrink: 0 }}>
                        {user.roles.includes('POLICYHOLDER') ? (
                          <Button
                            size="small"
                            variant="outlined"
                            onClick={() => setDocsTarget(user)}
                          >
                            Docs
                          </Button>
                        ) : null}
                        {user.status === 'PENDING' ? (
                          <>
                            <Button
                              size="small"
                              variant="contained"
                              color="success"
                              disabled={decisionMutation.isPending || !user.emailVerified}
                              onClick={() =>
                                decisionMutation.mutate({ userId: user.id, decision: 'approve' })
                              }
                            >
                              Approve
                            </Button>
                            <Button
                              size="small"
                              variant="outlined"
                              color="error"
                              disabled={decisionMutation.isPending}
                              onClick={() => {
                                setRejectTarget(user)
                                setRejectReason('')
                              }}
                            >
                              Reject
                            </Button>
                          </>
                        ) : null}
                      </Stack>
                    }
                  />
                ))}
              </Stack>
            </Box>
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
          </>
        )}
      </SectionCard>

      <Dialog open={rejectTarget !== null} onClose={() => setRejectTarget(null)} fullWidth maxWidth="xs">
        <DialogTitle>Reject {rejectTarget?.displayName}</DialogTitle>
        <DialogContent>
          <TextField
            label="Reason (optional)"
            fullWidth
            multiline
            minRows={2}
            value={rejectReason}
            onChange={(event) => setRejectReason(event.target.value)}
            slotProps={{ htmlInput: { maxLength: 500 } }}
            sx={{ mt: 1 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRejectTarget(null)}>Cancel</Button>
          <Button
            variant="contained"
            color="error"
            disabled={decisionMutation.isPending}
            onClick={() => {
              if (rejectTarget) {
                decisionMutation.mutate({
                  userId: rejectTarget.id,
                  decision: 'reject',
                  reason: rejectReason.trim() || undefined,
                })
              }
            }}
          >
            Reject account
          </Button>
        </DialogActions>
      </Dialog>

      {dialogOpen && (
        <Suspense fallback={null}>
          <ProvisionUserDialog open={dialogOpen} onClose={() => setDialogOpen(false)} />
        </Suspense>
      )}
      {docsTarget && (
        <Suspense fallback={null}>
          <KycDocumentsDialog user={docsTarget} onClose={() => setDocsTarget(null)} />
        </Suspense>
      )}
    </AppShell>
  )
}
