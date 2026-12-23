import {
  underwritingDecisionRequestSchema,
  type UnderwritingCase,
} from '@ehim/contracts'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { useState } from 'react'
import { z } from 'zod'
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  List,
  ListItem,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import {
  decideUnderwritingCase,
  startUnderwritingReview,
} from './api'
import { formatDateTimeIN, formatINRFromPaise } from '@/shared/lib/format'
import { shortId, userLabel } from './underwritingUi'
import { SectionCard, StatusChip } from '@/shared/components/ui'
import { useToast } from '@/shared/components/toastContext'

const decisionFormSchema = z.object({
  decision: z.enum(['APPROVED', 'DECLINED']),
  rationale: z
    .string()
    .trim()
    .min(3, 'Rationale must be at least 3 characters')
    .max(500, 'Rationale must be 500 characters or fewer'),
})

type DecisionFormValues = z.infer<typeof decisionFormSchema>

export function CaseDetail({
  underwritingCase,
  canAct,
  subject,
  memberNameById,
  productNameById,
  userNameById,
  onUpdated,
}: {
  underwritingCase: UnderwritingCase
  canAct: boolean
  subject: string | undefined
  memberNameById: Map<string, string>
  productNameById: Map<string, string>
  userNameById: Map<string, string>
  onUpdated: (next: UnderwritingCase) => void
}) {
  const [decisionOpen, setDecisionOpen] = useState(false)
  const toast = useToast()

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<DecisionFormValues>({
    resolver: zodResolver(decisionFormSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: { decision: 'APPROVED', rationale: '' },
  })

  const selectedDecision = useWatch({ control, name: 'decision' })

  const startMutation = useMutation({
    mutationFn: () => startUnderwritingReview(underwritingCase.id),
    onSuccess: (next) => {
      toast.success('Review started.')
      onUpdated(next)
    },
    onError: (error) => toast.error((error as Error).message),
  })

  const decisionMutation = useMutation({
    mutationFn: (values: z.infer<typeof underwritingDecisionRequestSchema>) =>
      decideUnderwritingCase(underwritingCase.id, values),
    onSuccess: (next) => {
      toast.success('Decision recorded.')
      setDecisionOpen(false)
      reset()
      onUpdated(next)
    },
    onError: (error) => toast.error((error as Error).message),
  })

  function onSubmit(values: DecisionFormValues) {
    decisionMutation.mutate({ decision: values.decision, rationale: values.rationale })
  }

  const decided = underwritingCase.status === 'APPROVED' || underwritingCase.status === 'DECLINED'
  const applicantName =
    underwritingCase.memberName ??
    memberNameById.get(underwritingCase.memberId) ??
    null

  function historyActorLabel(entry: UnderwritingCase['statusHistory'][number]) {
    if (entry.changedByName) return entry.changedByName
    if (
      applicantName &&
      !underwritingCase.agentId &&
      entry.changedBy === underwritingCase.userId
    ) {
      return applicantName
    }
    return userLabel(entry.changedBy, subject, userNameById)
  }

  return (
    <SectionCard
      title={applicantName ? `Case — ${applicantName}` : 'Underwriting case'}
      actions={<StatusChip status={underwritingCase.status} />}
    >
        <Stack spacing={2}>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={3}>
            <Stack spacing={0.5} sx={{ flex: 1 }}>
              <Typography variant="subtitle2">Application</Typography>
              <Typography variant="body2" title={underwritingCase.memberId}>
                Member:{' '}
                {underwritingCase.memberName ??
                  memberNameById.get(underwritingCase.memberId) ??
                  shortId(underwritingCase.memberId)}
              </Typography>
              <Typography variant="body2" title={underwritingCase.productId}>
                Product:{' '}
                {underwritingCase.productName ??
                  productNameById.get(underwritingCase.productId) ??
                  underwritingCase.productId}
              </Typography>
              <Typography
                variant="body2"
                title={`Plan version ID: ${underwritingCase.planVersionId}`}
              >
                Plan version: v{underwritingCase.planVersion}
              </Typography>
              <Typography variant="body2">Coverage type: {underwritingCase.coverageType}</Typography>
              {underwritingCase.agentId ? (
                <Typography
                  variant="body2"
                  title={underwritingCase.agentId}
                >
                  Agent:{' '}
                  {underwritingCase.agentName ?? shortId(underwritingCase.agentId)}
                </Typography>
              ) : null}
            </Stack>
            <Stack spacing={0.5} sx={{ flex: 1 }}>
              <Typography variant="subtitle2">Premium & members</Typography>
              <Typography variant="body2">
                Total premium:{' '}
                <strong>{formatINRFromPaise(underwritingCase.totalPremiumPaise)}</strong>{' '}
                {underwritingCase.currency}
              </Typography>
              <Typography variant="body2">
                Covered members: {underwritingCase.members.length}
              </Typography>
              {underwritingCase.members.map((member) => (
                <Typography key={member.memberRef} variant="body2" color="text.secondary">
                  {member.fullName} — {member.relationship}, age {member.age} (
                  {formatINRFromPaise(member.premiumPaise)})
                </Typography>
              ))}
            </Stack>
          </Stack>

          <Stack spacing={0.5}>
            <Typography variant="subtitle2">Assignment & decision</Typography>
            <Typography variant="body2">
              Assigned to:{' '}
              {underwritingCase.assignedToName ??
                userLabel(underwritingCase.assignedTo, subject, userNameById)}
            </Typography>
            {underwritingCase.rationale ? (
              <Typography variant="body2">Rationale: {underwritingCase.rationale}</Typography>
            ) : null}
            {underwritingCase.decidedBy ? (
              <Typography variant="body2">
                Decided by{' '}
                {underwritingCase.decidedByName ??
                  userLabel(underwritingCase.decidedBy, subject, userNameById)}{' '}
                at{' '}
                {underwritingCase.decidedAt ? formatDateTimeIN(underwritingCase.decidedAt) : '—'}
              </Typography>
            ) : null}
          </Stack>

          {canAct && !decided ? (
            <Stack direction="row" spacing={1}>
              {underwritingCase.status === 'PENDING' ? (
                <Button
                  variant="contained"
                  disabled={startMutation.isPending}
                  onClick={() => startMutation.mutate()}
                >
                  Start review
                </Button>
              ) : null}
              {underwritingCase.status === 'UNDER_REVIEW' ? (
                <Button variant="contained" onClick={() => setDecisionOpen(true)}>
                  Record decision
                </Button>
              ) : null}
            </Stack>
          ) : null}

          <Stack spacing={0.5}>
            <Typography variant="subtitle2">Status history</Typography>
            <List dense disablePadding>
              {[...underwritingCase.statusHistory].reverse().map((entry, index) => (
                <ListItem key={index} disableGutters>
                  <Typography variant="body2" color="text.secondary">
                    {formatDateTimeIN(entry.changedAt)} — {entry.status} by{' '}
                    {historyActorLabel(entry)}
                    {entry.note ? ` — ${entry.note}` : ''}
                  </Typography>
                </ListItem>
              ))}
            </List>
          </Stack>
        </Stack>

      <Dialog open={decisionOpen} onClose={() => setDecisionOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Underwriting decision</DialogTitle>
        <DialogContent>
          <Stack
            spacing={2}
            sx={{ mt: 1 }}
            component="form"
            onSubmit={handleSubmit(onSubmit)}
            noValidate
          >
            <Controller
              name="decision"
              control={control}
              render={({ field }) => (
                <FormControl fullWidth>
                  <InputLabel>Decision</InputLabel>
                  <Select label="Decision" {...field}>
                    <MenuItem value="APPROVED">APPROVED</MenuItem>
                    <MenuItem value="DECLINED">DECLINED</MenuItem>
                  </Select>
                </FormControl>
              )}
            />
            <TextField
              fullWidth
              label="Rationale"
              required
              multiline
              minRows={2}
              {...register('rationale')}
              error={Boolean(errors.rationale)}
              helperText={errors.rationale?.message ?? 'Required — recorded on the case and visible to the applicant.'}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDecisionOpen(false)}>Cancel</Button>
          <Button
            type="button"
            variant="contained"
            color={selectedDecision === 'DECLINED' ? 'error' : 'primary'}
            disabled={isSubmitting || decisionMutation.isPending}
            onClick={handleSubmit(onSubmit)}
          >
            Record decision
          </Button>
        </DialogActions>
      </Dialog>
    </SectionCard>
  )
}
