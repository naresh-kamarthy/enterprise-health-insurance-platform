import {
  Alert,
  Box,
  Button,
  Chip,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Controller, useForm } from 'react-hook-form'
import { useState, type ReactNode } from 'react'
import { z } from 'zod'
import type { Claim, ClaimAdjudicationResult } from '@ehim/contracts'
import { formatDateIN, formatDateTimeIN, formatINRFromPaise } from '@/shared/lib/format'
import { EmptyState, SectionCard, StatusChip } from '@/shared/components/ui'

const DISPLAY_FONT = '"Sora", Inter, sans-serif'

const ITEM_SCROLL_SX = {
  height: { xs: 'auto', md: 480 },
  maxHeight: { xs: 480, md: 'none' },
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
import { numberFieldKeyDown } from '@/shared/components/formUtils'
import { useToast } from '@/shared/components/toastContext'
import {
  adjudicateClaim,
  adjudicateReviewQueue,
  decideClaim,
  decidePriorAuthorization,
  fetchReviewQueue,
  startClaimReview,
  startPriorAuthorizationReview,
} from './api'
import { ClaimSignals } from './ClaimSignals'

type PaDecision = 'APPROVED' | 'DENIED'
type ClaimDecision = 'APPROVED' | 'PARTIALLY_APPROVED' | 'DENIED'

const decisionFormSchema = z.object({
  decision: z.string().min(1, 'Select a decision'),
  amountRupees: z
    .string()
    .trim()
    .refine(
      (value) =>
        value === '' ||
        (Number.isFinite(Number(value)) && Number(value) >= 0.01),
      'Enter an amount of at least ₹0.01',
    ),
  rationale: z
    .string()
    .trim()
    .min(3, 'Rationale must be at least 3 characters')
    .max(2000, 'Rationale is too long'),
})

type DecisionFormValues = z.infer<typeof decisionFormSchema>

function DecisionForm({
  kind,
  id,
  decisions,
  onDone,
}: {
  kind: 'pa' | 'claim'
  id: string
  decisions: readonly string[]
  onDone: () => void
}) {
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
    /* v8 ignore next -- callers always pass a non-empty decisions list */
    defaultValues: { decision: decisions[0] ?? '', amountRupees: '', rationale: '' },
  })

  const mutation = useMutation({
    mutationFn: async (values: DecisionFormValues) => {
      const approvedAmountPaise = values.amountRupees
        ? Math.round(Number(values.amountRupees) * 100)
        : undefined
      const shared = {
        rationale: values.rationale,
        ...(approvedAmountPaise !== undefined ? { approvedAmountPaise } : {}),
      }
      if (kind === 'pa') {
        await decidePriorAuthorization(id, { ...shared, decision: values.decision as PaDecision })
      } else {
        await decideClaim(id, { ...shared, decision: values.decision as ClaimDecision })
      }
    },
    onSuccess: () => {
      toast.success('Decision recorded.')
      reset()
      onDone()
    },
    onError: (error) => toast.error((error as Error).message),
  })

  function onSubmit(values: DecisionFormValues) {
    mutation.mutate(values)
  }

  return (
    <Stack
      spacing={1}
      sx={{ mt: 1, maxWidth: 420 }}
      component="form"
      onSubmit={handleSubmit(onSubmit)}
      noValidate
    >
      <Stack direction="row" spacing={1}>
        <Controller
          name="decision"
          control={control}
          render={({ field }) => (
            <Select size="small" {...field} error={Boolean(errors.decision)}>
              {decisions.map((option) => (
                <MenuItem key={option} value={option}>
                  {option.replace(/_/g, ' ')}
                </MenuItem>
              ))}
            </Select>
          )}
        />
        <TextField
          size="small"
          label="Approved amount (INR, optional)"
          type="number"
          {...register('amountRupees')}
          onKeyDown={numberFieldKeyDown()}
          slotProps={{ htmlInput: { min: 0.01, step: 0.01 } }}
          error={Boolean(errors.amountRupees)}
          helperText={errors.amountRupees?.message}
        />
      </Stack>
      {/* v8 ignore next -- the decision select only offers schema-valid options */}
      {errors.decision ? (
        <Typography variant="caption" color="error">
          {errors.decision.message}
        </Typography>
      ) : null}
      <TextField
        size="small"
        required
        multiline
        minRows={2}
        label="Decision rationale"
        {...register('rationale')}
        error={Boolean(errors.rationale)}
        helperText={errors.rationale?.message}
      />
      <Box>
        <Button
          size="small"
          type="submit"
          variant="contained"
          disabled={isSubmitting || mutation.isPending}
        >
          {mutation.isPending ? 'Recording…' : 'Record decision'}
        </Button>
      </Box>
    </Stack>
  )
}

function AdjudicationDetails({ adjudication }: { adjudication: NonNullable<Claim['autoAdjudication']> }) {
  return (
    <Box sx={{ mt: 0.5 }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        <Chip
          size="small"
          variant="outlined"
          color={adjudication.outcome === 'ESCALATED' ? 'warning' : 'info'}
          label={`Auto-adjudication ${adjudication.outcome.replace(/_/g, ' ')}`}
        />
        <Typography variant="caption" color="text.secondary">
          {formatDateTimeIN(adjudication.decidedAt)} · {adjudication.engine} v
          {adjudication.engineVersion}
        </Typography>
      </Stack>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25 }}>
        {adjudication.reasons.join('; ')}
      </Typography>
      {adjudication.aiAssessment && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25 }}>
          AI assist ({Math.round(adjudication.aiAssessment.confidence)}%):{' '}
          {adjudication.aiAssessment.recommendation} — {adjudication.aiAssessment.summary}
        </Typography>
      )}
    </Box>
  )
}

function ReviewItem({
  kind,
  id,
  status,
  title,
  secondary,
  autoAdjudication,
  onChanged,
}: {
  kind: 'pa' | 'claim'
  id: string
  status: string
  title: string
  secondary: ReactNode
  autoAdjudication?: Claim['autoAdjudication'] | null
  onChanged: () => void
}) {
  const [deciding, setDeciding] = useState(false)
  const [adjudicationPreview, setAdjudicationPreview] =
    useState<ClaimAdjudicationResult | null>(null)
  const toast = useToast()
  const startMutation = useMutation({
    mutationFn: async () => {
      if (kind === 'pa') {
        await startPriorAuthorizationReview(id)
      } else {
        await startClaimReview(id)
      }
    },
    onSuccess: () => {
      toast.success('Review started.')
      onChanged()
    },
    onError: (error) => toast.error((error as Error).message),
  })

  const adjudicateMutation = useMutation({
    mutationFn: () => adjudicateClaim(id),
    onSuccess: (result) => {
      setAdjudicationPreview(result)
      toast.success(
        `Auto-adjudication ${result.outcome.toLowerCase().replace(/_/g, ' ')} applied.`,
      )
      onChanged()
    },
    onError: (error) => toast.error((error as Error).message),
  })

  const awaitingReview = status === 'SUBMITTED' || status === 'RECEIVED'
  const adjudicable = kind === 'claim' && (status === 'RECEIVED' || status === 'UNDER_REVIEW')
  const decisions: readonly string[] =
    kind === 'pa' ? (['APPROVED', 'DENIED'] as const) : (['APPROVED', 'PARTIALLY_APPROVED', 'DENIED'] as const)

  return (
    <Box
      sx={{
        border: '1px solid #eef1f6',
        borderRadius: '14px',
        bgcolor: '#ffffff',
        p: { xs: 1.75, sm: 2 },
      }}
    >
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1.5}
        sx={{ alignItems: { sm: 'flex-start' }, justifyContent: 'space-between' }}
      >
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
            <Typography
              sx={{
                fontFamily: DISPLAY_FONT,
                fontWeight: 700,
                fontSize: '0.92rem',
                color: '#101828',
              }}
            >
              {title}
            </Typography>
            <StatusChip status={status} />
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, fontSize: '0.83rem' }}>
            {secondary}
          </Typography>
          {autoAdjudication && <AdjudicationDetails adjudication={autoAdjudication} />}
        </Box>
        <Stack spacing={1} sx={{ alignItems: { xs: 'flex-start', sm: 'flex-end' }, flexShrink: 0 }}>
        {awaitingReview && (
          <Button
            size="small"
            variant="outlined"
            disabled={startMutation.isPending}
            onClick={() => startMutation.mutate()}
          >
            Start review
          </Button>
        )}
        {adjudicable && (
          <Button
            size="small"
            variant="outlined"
            color="info"
            disabled={adjudicateMutation.isPending}
            onClick={() => adjudicateMutation.mutate()}
          >
            {adjudicateMutation.isPending ? 'Running…' : 'Auto-adjudicate'}
          </Button>
        )}
        {adjudicationPreview && (
          <Box sx={{ maxWidth: 420, textAlign: 'right' }}>
            <Typography variant="caption" color="text.secondary">
              Outcome {adjudicationPreview.outcome.replace(/_/g, ' ')}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
              {adjudicationPreview.reasons.join('; ')}
            </Typography>
          </Box>
        )}
        {status === 'UNDER_REVIEW' && !deciding && (
          <Button size="small" variant="contained" onClick={() => setDeciding(true)}>
            Decide
          </Button>
        )}
        {status === 'UNDER_REVIEW' && deciding && (
          <DecisionForm
            kind={kind}
            id={id}
            decisions={decisions}
            onDone={() => {
              setDeciding(false)
              onChanged()
            }}
          />
        )}
        </Stack>
      </Stack>
    </Box>
  )
}

export function ReviewQueuePanel({ onChanged }: { onChanged: () => void }) {
  const toast = useToast()
  const queueQuery = useQuery({ queryKey: ['review-queue'], queryFn: fetchReviewQueue })
  const sweepMutation = useMutation({
    mutationFn: () => adjudicateReviewQueue(),
    onSuccess: (decided) => {
      toast.success(
        decided.length > 0
          ? `Auto-adjudication decided ${decided.length} claim${decided.length === 1 ? '' : 's'}.`
          : 'Auto-adjudication ran — no claims were decided.',
      )
      onChanged()
    },
    onError: (error) => toast.error((error as Error).message),
  })

  if (queueQuery.isPending) {
    return <Typography color="text.secondary">Loading review queue…</Typography>
  }
  if (queueQuery.isError) {
    return <Alert severity="error">{queueQuery.error.message}</Alert>
  }

  const { priorAuthorizations, claims } = queueQuery.data
  const empty = priorAuthorizations.length === 0 && claims.length === 0

  return (
    <Stack spacing={3}>
      {empty && (
        <SectionCard>
          <EmptyState
            title="Queue clear"
            description="No prior authorizations or claims are awaiting review."
          />
        </SectionCard>
      )}
      {priorAuthorizations.length > 0 && (
        <SectionCard
          title="Prior authorizations"
          actions={
            <Chip
              size="small"
              color="primary"
              variant="outlined"
              label={`${priorAuthorizations.length} awaiting`}
              sx={{ fontWeight: 700 }}
            />
          }
        >
            <Box sx={ITEM_SCROLL_SX}>
              <Stack spacing={1.25}>
                {priorAuthorizations.map((pa) => (
                  <ReviewItem
                    key={pa.id}
                    kind="pa"
                    id={pa.id}
                    status={pa.status}
                    title={pa.reference}
                    secondary={`${pa.procedureCode} · ${formatDateIN(pa.serviceDate)} · requested ${
                      pa.requestedAmountPaise !== null
                        ? formatINRFromPaise(pa.requestedAmountPaise)
                        : '—'
                    }`}
                    onChanged={onChanged}
                  />
                ))}
              </Stack>
            </Box>
        </SectionCard>
      )}
      {claims.length > 0 && (
        <SectionCard
          title="Claims"
          actions={
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Chip
                size="small"
                color="primary"
                variant="outlined"
                label={`${claims.length} awaiting`}
                sx={{ fontWeight: 700 }}
              />
              <Button
                size="small"
                variant="outlined"
                color="info"
                disabled={sweepMutation.isPending}
                onClick={() => sweepMutation.mutate()}
              >
                {sweepMutation.isPending ? 'Adjudicating…' : 'Auto-adjudicate queue'}
              </Button>
            </Stack>
          }
        >
            <Box sx={ITEM_SCROLL_SX}>
              <Stack spacing={1.25}>
                {claims.map((claim) => (
                  <ReviewItem
                    key={claim.id}
                    kind="claim"
                    id={claim.id}
                    status={claim.status}
                    title={claim.reference}
                    autoAdjudication={claim.autoAdjudication}
                    secondary={
                      <>
                        {`${formatDateIN(claim.serviceDateFrom)} · claimed ${formatINRFromPaise(
                          claim.claimedAmountPaise,
                        )}`}
                        <ClaimSignals signals={claim.signals} />
                      </>
                    }
                    onChanged={onChanged}
                  />
                ))}
              </Stack>
            </Box>
        </SectionCard>
      )}
    </Stack>
  )
}
