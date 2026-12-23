import { AGENT_STATUS_TRANSITIONS, type Agent, type AgentStatus, type MemberDirectoryEntry } from '@ehim/contracts'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import {
  Alert,
  Autocomplete,
  Button,
  FormControl,
  InputLabel,
  List,
  ListItem,
  ListItemText,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import {
  assignAgentMember,
  listAgents,
  unassignAgentMember,
  updateAgent,
  updateAgentStatus,
} from './api'
import { searchMembers } from '../members/api'
import { formatDateTimeIN } from '@/shared/lib/format'
import { AgentFacts } from './agentUi'
import { shortId, useMemberNameById } from './agentHooks'
import { SectionCard, StatusChip } from '@/shared/components/ui'
import { useToast } from '@/shared/components/toastContext'

const assignMemberSchema = z.object({
  memberId: z.string().trim().min(1, 'Member ID is required').max(100, 'Member ID is too long'),
})

type AssignMemberFormValues = z.infer<typeof assignMemberSchema>

export function AgentDetail({
  agent,
  canManage,
  userNameById,
  onChanged,
}: {
  agent: Agent
  canManage: boolean
  userNameById?: Map<string, string>
  onChanged: (next: Agent) => void
}) {
  const [memberSearch, setMemberSearch] = useState('')
  const [selectedMember, setSelectedMember] = useState<MemberDirectoryEntry | null>(null)
  const [renewExpiry, setRenewExpiry] = useState(agent.licenseExpiry ?? '')
  const toast = useToast()

  const memberNameById = useMemberNameById(agent.assignedMemberIds)

  const allAgentsQuery = useQuery({
    queryKey: ['agents', 'assigned-members'],
    queryFn: () => listAgents({ limit: 200 }),
    enabled: canManage,
  })
  const assignedMemberIds = useMemo(() => {
    const ids = new Set<string>()
    for (const item of allAgentsQuery.data ?? []) {
      for (const id of item.assignedMemberIds) ids.add(id)
    }
    return ids
  }, [allAgentsQuery.data])

  const memberSearchQuery = useQuery({
    queryKey: ['members', 'search', memberSearch.trim()],
    queryFn: () => searchMembers(memberSearch.trim()),
    enabled: memberSearch.trim().length >= 2,
  })
  const assignableMembers = useMemo(
    () => (memberSearchQuery.data ?? []).filter((member) => !assignedMemberIds.has(member.id)),
    [memberSearchQuery.data, assignedMemberIds],
  )

  const memberForm = useForm<AssignMemberFormValues>({
    resolver: zodResolver(assignMemberSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: { memberId: '' },
  })
  const {
    handleSubmit: handleMemberSubmit,
    reset: resetMemberForm,
    formState: { errors: memberErrors, isSubmitting: isMemberSubmitting },
  } = memberForm

  const mutation = useMutation({
    mutationFn: async (action: () => Promise<Agent>) => action(),
    onSuccess: (next) => {
      toast.success('Agent updated.')
      resetMemberForm()
      setSelectedMember(null)
      setMemberSearch('')
      memberForm.setValue('memberId', '')
      onChanged(next)
    },
    onError: (error) => toast.error((error as Error).message),
  })

  const transitions = AGENT_STATUS_TRANSITIONS[agent.status].filter(
    (target) => !(target === 'ACTIVE' && agent.licenseExpired),
  )

  function handleTransition(target: AgentStatus) {
    mutation.mutate(() => updateAgentStatus(agent.id, { status: target }))
  }

  function onAssignMember(values: AssignMemberFormValues) {
    mutation.mutate(() => assignAgentMember(agent.id, { memberId: values.memberId }))
  }

  return (
    <SectionCard
      title={agent.fullName}
      subtitle={agent.reference}
      actions={<StatusChip status={agent.status} />}
    >
        <AgentFacts agent={agent} userNameById={userNameById} />

        <Typography variant="subtitle2">Status history</Typography>
        <List dense disablePadding sx={{ mb: 2 }}>
          {agent.statusHistory.map((entry, index) => (
            <ListItem key={`${entry.changedAt}-${index}`} disableGutters>
              <ListItemText
                primary={`${entry.status} · ${formatDateTimeIN(entry.changedAt)} · ${
                  userNameById?.get(entry.changedBy) ?? shortId(entry.changedBy)
                }`}
                secondary={entry.note ?? undefined}
              />
            </ListItem>
          ))}
        </List>

        <Typography variant="subtitle2">Assigned members</Typography>
        <List dense disablePadding sx={{ mb: 2 }}>
          {agent.assignedMemberIds.map((id) => (
            <ListItem
              key={id}
              disableGutters
              secondaryAction={
                canManage ? (
                  <Button
                    size="small"
                    color="error"
                    disabled={mutation.isPending}
                    onClick={() =>
                      mutation.mutate(() => unassignAgentMember(agent.id, id))
                    }
                  >
                    Remove
                  </Button>
                ) : undefined
              }
            >
              <ListItemText primary={memberNameById.get(id) ?? id} />
            </ListItem>
          ))}
          {agent.assignedMemberIds.length === 0 ? (
            <ListItem disableGutters>
              <ListItemText
                primary={
                  <Typography variant="body2" color="text.secondary">
                    No members assigned.
                  </Typography>
                }
              />
            </ListItem>
          ) : null}
        </List>

        {canManage ? (
          <Stack spacing={2}>
            {agent.licenseExpired ? (
              <Alert severity="warning">
                This agent's license has expired. Renew the license below before activating the
                agent or assigning members.
              </Alert>
            ) : null}
            {agent.licenseExpired ? (
              <Stack
                direction={{ xs: 'column', md: 'row' }}
                spacing={2}
                sx={{ alignItems: { md: 'center' } }}
              >
                <TextField
                  size="small"
                  type="date"
                  label="New license expiry"
                  value={renewExpiry}
                  onChange={(e) => setRenewExpiry(e.target.value)}
                  slotProps={{ inputLabel: { shrink: true } }}
                  sx={{ minWidth: 220 }}
                />
                <Button
                  variant="contained"
                  disabled={mutation.isPending || !renewExpiry}
                  onClick={() =>
                    mutation.mutate(() =>
                      updateAgent(agent.id, { licenseExpiry: renewExpiry }),
                    )
                  }
                >
                  Renew license
                </Button>
              </Stack>
            ) : null}
            <Stack
              direction={{ xs: 'column', md: 'row' }}
              spacing={2}
              component="form"
              onSubmit={handleMemberSubmit(onAssignMember)}
              noValidate
              sx={{ alignItems: { md: 'center' } }}
            >
              <Autocomplete
                size="small"
                sx={{ minWidth: 320, flex: 1 }}
                disabled={agent.licenseExpired}
                options={assignableMembers}
                filterOptions={(options) => options}
                getOptionLabel={(option) => option.fullName}
                value={selectedMember}
                inputValue={memberSearch}
                onInputChange={(_, value, reason) => {
                  if (reason !== 'reset') setMemberSearch(value)
                }}
                onChange={(_, option) => {
                  setSelectedMember(option)
                  memberForm.setValue('memberId', option?.id ?? '', {
                    shouldValidate: true,
                  })
                  if (memberErrors.memberId) memberForm.clearErrors('memberId')
                }}
                isOptionEqualToValue={(option, value) => option.id === value.id}
                loading={memberSearchQuery.isFetching}
                renderOption={(props, option) => (
                  <li {...props} key={option.id}>
                    {option.fullName}
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ ml: 1 }}
                    >
                      {option.status}
                    </Typography>
                  </li>
                )}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label="Assign member"
                    placeholder="Search members by name…"
                    error={Boolean(memberErrors.memberId)}
                    helperText={
                      memberErrors.memberId?.message ??
                      'Pick a member — members already assigned to an agent are hidden.'
                    }
                  />
                )}
              />
              <Button
                type="submit"
                variant="outlined"
                disabled={mutation.isPending || isMemberSubmitting || agent.licenseExpired}
              >
                Assign member
              </Button>
            </Stack>

            {transitions.length > 0 ? (
              <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ alignItems: { md: 'center' } }}>
                <FormControl sx={{ minWidth: 200 }}>
                  <InputLabel>Transition to</InputLabel>
                  <Select
                    label="Transition to"
                    value=""
                    onChange={(e) => {
                      const target = e.target.value as AgentStatus
                      /* v8 ignore next 2 -- the select only offers non-empty status values */
                      if (!target) return
                      handleTransition(target)
                    }}
                  >
                    {transitions.map((target) => (
                      <MenuItem key={target} value={target}>
                        {target}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Stack>
            ) : null}
          </Stack>
        ) : null}
    </SectionCard>
  )
}
