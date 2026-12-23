import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Chip,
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
import ExpandMoreOutlinedIcon from '@mui/icons-material/ExpandMoreOutlined'
import type {
  WorkflowRun,
  WorkflowRunStatus,
  WorkflowStepResult,
} from '@ehim/contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useAuthStore } from '../auth/authStore'
import { AppShell } from '@/app/shell/AppShell'
import { formatDateTimeIN } from '@/shared/lib/format'
import { hasAnyRole } from '@/app/shell/navigation'
import { listWorkflowRuns, triggerWorkflowRun } from './api'
import { AsyncState, SectionCard, StatusChip } from '@/shared/components/ui'
import { useToast } from '@/shared/components/toastContext'

const WORKFLOW_VIEW_ROLES = [
  'UNDERWRITER',
  'CLAIMS_ANALYST',
  'PLATFORM_ADMIN',
] as const
const WORKFLOW_TRIGGER_ROLES = ['CLAIMS_ANALYST', 'PLATFORM_ADMIN'] as const

const STATUS_OPTIONS: readonly (WorkflowRunStatus | '')[] = [
  '',
  'RUNNING',
  'COMPLETED',
  'FAILED',
]

function shortId(id: string) {
  return id.length > 14 ? `${id.slice(0, 10)}…` : id
}

function StepDetail({ step }: { step: WorkflowStepResult }) {
  if (!step.detail || typeof step.detail !== 'object') return null
  const triage =
    step.stepId === 'gemini_triage' && step.detail['action']
      ? {
          action: step.detail['action'],
          confidence: step.detail['confidence'],
          engine: step.detail['engine'],
          summary: step.detail['summary'],
          flags: step.detail['flags'],
        }
      : null
  const adjudication =
    step.stepId === 'adjudicate' && step.detail['outcome']
      ? {
          outcome: step.detail['outcome'],
          applied: step.detail['applied'],
          reasons: step.detail['reasons'],
        }
      : null
  const investigation =
    step.stepId === 'open_investigation' && step.detail['reference']
      ? {
          reference: step.detail['reference'],
          investigationId: step.detail['investigationId'],
        }
      : null

  return (
    <Box sx={{ pl: 2, mt: 0.5 }}>
      {triage ? (
        <Stack spacing={0.5}>
          <Typography variant="body2">
            Triage action <strong>{String(triage.action)}</strong>
            {typeof triage.confidence === 'number' ? ` · ${triage.confidence}% confidence` : ''}
            {typeof triage.engine === 'string' ? ` · ${triage.engine}` : ''}
          </Typography>
          {typeof triage.summary === 'string' ? (
            <Typography variant="body2" color="text.secondary">
              {triage.summary}
            </Typography>
          ) : null}
          {Array.isArray(triage.flags) && triage.flags.length > 0 ? (
            <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
              {triage.flags.map((flag, index) => (
                <Chip key={index} size="small" variant="outlined" label={String(flag)} />
              ))}
            </Stack>
          ) : null}
        </Stack>
      ) : null}
      {adjudication ? (
        <Stack spacing={0.5}>
          <Typography variant="body2">
            Outcome <strong>{String(adjudication.outcome)}</strong>
            {adjudication.applied ? ' (applied to claim)' : ' (dry-run / not applied)'}
          </Typography>
          {Array.isArray(adjudication.reasons) && adjudication.reasons.length > 0 ? (
            <Typography variant="body2" color="text.secondary">
              {adjudication.reasons.map((reason) => String(reason)).join('; ')}
            </Typography>
          ) : null}
        </Stack>
      ) : null}
      {investigation ? (
        <Typography variant="body2">
          Investigation <strong>{String(investigation.reference)}</strong> opened
        </Typography>
      ) : null}
      {!triage && !adjudication && !investigation ? (
        <Typography variant="body2" color="text.secondary" component="pre" sx={{ m: 0, whiteSpace: 'pre-wrap' }}>
          {JSON.stringify(step.detail, null, 2)}
        </Typography>
      ) : null}
    </Box>
  )
}

const DISPLAY_FONT = '"Sora", Inter, sans-serif'

const RUNS_SCROLL_SX = {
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
} as const

function WorkflowRunAccordion({ run }: { run: WorkflowRun }) {
  return (
    <Accordion
      disableGutters
      elevation={0}
      sx={{
        border: '1px solid #eef1f6',
        borderRadius: '14px !important',
        '&:before': { display: 'none' },
        '&.Mui-expanded': { margin: 0 },
      }}
    >
      <AccordionSummary expandIcon={<ExpandMoreOutlinedIcon />}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={1}
          sx={{ alignItems: { sm: 'center' }, justifyContent: 'space-between', width: '100%', pr: 1 }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
              <Typography
                sx={{
                  fontFamily: DISPLAY_FONT,
                  fontWeight: 700,
                  fontSize: '0.92rem',
                  color: '#101828',
                }}
              >
                {run.workflowId}
              </Typography>
              <StatusChip status={run.status} />
              <Chip size="small" variant="outlined" label={run.trigger} />
              <Chip size="small" variant="outlined" label={`v${run.workflowVersion}`} />
            </Stack>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.4 }}>
              {run.subjectType} {shortId(run.subjectId)} · triggered {formatDateTimeIN(run.startedAt)}
              {run.completedAt ? ` · completed ${formatDateTimeIN(run.completedAt)}` : ''}
            </Typography>
          </Box>
          <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
            {run.steps.length} step{run.steps.length === 1 ? '' : 's'}
          </Typography>
        </Stack>
      </AccordionSummary>
      <AccordionDetails sx={{ pt: 0 }}>
        <List dense disablePadding>
          {run.steps.map((step) => (
            <ListItem key={step.stepId} disableGutters sx={{ alignItems: 'flex-start' }}>
              <ListItemText
                primary={
                  <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                    <StatusChip status={step.status} />
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {step.stepId}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {step.type}
                    </Typography>
                  </Stack>
                }
                secondary={
                  <>
                    {step.summary ? (
                      <Typography variant="body2" color="text.secondary" component="span" sx={{ display: 'block' }}>
                        {step.summary}
                      </Typography>
                    ) : null}
                    <StepDetail step={step} />
                  </>
                }
              />
            </ListItem>
          ))}
        </List>
      </AccordionDetails>
    </Accordion>
  )
}

export function WorkflowsPage() {
  const principal = useAuthStore((state) => state.principal)
  const canView = hasAnyRole(principal, WORKFLOW_VIEW_ROLES)
  const canTrigger = hasAnyRole(principal, WORKFLOW_TRIGGER_ROLES)
  const isUnderwriter =
    hasAnyRole(principal, ['UNDERWRITER']) && !hasAnyRole(principal, ['PLATFORM_ADMIN'])
  const isClaimsAnalyst =
    hasAnyRole(principal, ['CLAIMS_ANALYST']) && !hasAnyRole(principal, ['PLATFORM_ADMIN'])
  const queryClient = useQueryClient()
  const toast = useToast()

  const [statusFilter, setStatusFilter] = useState<WorkflowRunStatus | ''>('')
  const [claimIdFilter, setClaimIdFilter] = useState('')
  const [triggerClaimId, setTriggerClaimId] = useState('')
  const [triggerWorkflowId, setTriggerWorkflowId] = useState('')

  const runsQuery = useQuery({
    queryKey: ['workflow-runs', statusFilter, claimIdFilter],
    queryFn: () =>
      listWorkflowRuns({
        limit: 50,
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(claimIdFilter.trim() ? { claimId: claimIdFilter.trim() } : {}),
      }),
    enabled: canView,
    refetchInterval: (query) =>
      (query.state.data ?? []).some((run) => run.status === 'RUNNING') ? 5000 : false,
  })

  const triggerMutation = useMutation({
    mutationFn: triggerWorkflowRun,
    onSuccess: (run) => {
      toast.success(`Workflow run ${run.id} completed with status ${run.status}.`)
      setTriggerClaimId('')
      setTriggerWorkflowId('')
      void queryClient.invalidateQueries({ queryKey: ['workflow-runs'] })
      void queryClient.invalidateQueries({ queryKey: ['claims'] })
      void queryClient.invalidateQueries({ queryKey: ['review-queue'] })
      void queryClient.invalidateQueries({ queryKey: ['investigations'] })
    },
    onError: (error) => toast.error((error as Error).message),
  })

  const runs = runsQuery.data ?? []

  return (
    <AppShell>
      <Stack spacing={2.5} sx={{ mt: { xs: 2, md: 3 } }}>
        {canTrigger ? (
          <SectionCard
            title="Trigger workflow manually"
            subtitle="Runs the claims intake pipeline against an existing claim. Adjudication still respects plan rules and never auto-denies."
          >
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ alignItems: { md: 'center' } }}>
              <TextField
                label="Claim ID"
                value={triggerClaimId}
                onChange={(event) => setTriggerClaimId(event.target.value)}
                fullWidth
                required
                sx={{ flex: 1 }}
              />
              <TextField
                label="Workflow ID (optional)"
                value={triggerWorkflowId}
                onChange={(event) => setTriggerWorkflowId(event.target.value)}
                fullWidth
                placeholder="claims.intake_pipeline"
                sx={{ flex: 1 }}
              />
              <Button
                variant="contained"
                sx={{ flexShrink: 0, whiteSpace: 'nowrap' }}
                disabled={triggerMutation.isPending || triggerClaimId.trim().length === 0}
                onClick={() =>
                  triggerMutation.mutate({
                    claimId: triggerClaimId.trim(),
                    ...(triggerWorkflowId.trim() ? { workflowId: triggerWorkflowId.trim() } : {}),
                  })
                }
              >
                {triggerMutation.isPending ? 'Running…' : 'Run workflow'}
              </Button>
            </Stack>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
              Claim ID is the claim's internal ID (visible on the Claims page). Workflow ID
              defaults to claims.intake_pipeline.
            </Typography>
            {triggerMutation.isError ? (
              <Alert severity="error" sx={{ mt: 2 }}>
                {(triggerMutation.error as Error).message}
              </Alert>
            ) : null}
          </SectionCard>
        ) : null}

        <SectionCard
          title="Workflow runs"
          subtitle={
            isUnderwriter || isClaimsAnalyst
              ? 'Automated pipeline executions across claims — expand a run to inspect each step.'
              : 'Every automated pipeline execution, newest first.'
          }
          actions={
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              {runs.some((run) => run.status === 'RUNNING') ? (
                <Chip
                  size="small"
                  color="info"
                  variant="outlined"
                  label="Live"
                  sx={{ fontWeight: 700 }}
                />
              ) : null}
              <Chip
                size="small"
                color="primary"
                variant="outlined"
                label={`${runs.length} runs`}
                sx={{ fontWeight: 700 }}
              />
              <FormControl size="small" sx={{ minWidth: 160 }}>
                <InputLabel>Status</InputLabel>
                <Select
                  label="Status"
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value as WorkflowRunStatus | '')}
                >
                  {STATUS_OPTIONS.map((option) => (
                    <MenuItem key={option || 'all'} value={option}>
                      {option === '' ? 'All statuses' : option}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <TextField
                size="small"
                label="Claim ID"
                value={claimIdFilter}
                onChange={(event) => setClaimIdFilter(event.target.value)}
                sx={{ minWidth: 200 }}
              />
            </Stack>
          }
        >
          <AsyncState
            isPending={runsQuery.isPending}
            isError={runsQuery.isError}
            error={runsQuery.error}
            isEmpty={runs.length === 0}
            emptyTitle="No workflow runs yet"
            emptyDescription="Runs appear here when a claim is registered with the workflow engine enabled, or when a reviewer triggers a pipeline manually."
          >
            <Box sx={RUNS_SCROLL_SX}>
              <Stack spacing={1.25}>
                {runs.map((run) => (
                  <WorkflowRunAccordion key={run.id} run={run} />
                ))}
              </Stack>
            </Box>
          </AsyncState>
        </SectionCard>
      </Stack>
    </AppShell>
  )
}
