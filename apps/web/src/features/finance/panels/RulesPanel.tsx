import {
  Alert,
  Button,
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Controller, useForm } from 'react-hook-form'
import { useState } from 'react'
import { z } from 'zod'
import { fetchProducts } from '@/features/products/api'
import {
  createCommissionRule,
  listCommissionRules,
  setCommissionRuleStatus,
} from '../api'
import { SectionCard, StatusChip } from '@/shared/components/ui'
import { useToast } from '@/shared/components/toastContext'
import { numberFieldKeyDown } from '@/shared/components/formUtils'

// Event types that can actually accrue commission — mirrors
// commissionBasisFor in finance-service. Cancellation, notice, document,
// investigation, and agent events never produce commission.
const COMMISSIONABLE_EVENT_TYPES = [
  'coverage.enrollment.activated',
  'coverage.renewal.completed',
  'coverage.policy.reinstated',
  'claims.prior_authorization.submitted',
  'claims.prior_authorization.decided',
  'claims.claim.received',
  'claims.claim.decided',
  'payments.payment.state_changed',
] as const
const EVENT_TYPES = COMMISSIONABLE_EVENT_TYPES

function formatEffectiveRange(from: string, to: string | null) {
  const fmt = (iso: string) => new Date(iso).toLocaleDateString('en-IN')
  return `${fmt(from)} → ${to ? fmt(to) : 'ongoing'}`
}

function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function defaultRange(): { from: string; to: string } {
  const to = new Date()
  const from = new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000)
  return { from: toLocalInput(from), to: toLocalInput(to) }
}

const DEFAULT_RANGE = defaultRange()

const ruleFormSchema = z
  .object({
    code: z.string().trim().min(1, 'Code is required').max(50, 'Code must be 50 characters or fewer'),
    eventType: z.string().min(1, 'Select an event type'),
    productId: z.string().trim().max(100, 'Product ID is too long'),
    ratePercent: z
      .string()
      .trim()
      .min(1, 'Rate is required')
      .refine((value) => {
        const rate = Number(value)
        return Number.isFinite(rate) && rate >= 0.01 && rate <= 1000
      }, 'Enter a rate between 0.01% and 1000%')
      .refine(
        (value) => Number.isInteger(Number(value) * 100),
        'Rate supports at most 2 decimal places (basis points)',
      ),
    effectiveFrom: z
      .string()
      .min(1, 'Effective from is required')
      .refine((value) => !Number.isNaN(new Date(value).getTime()), 'Enter a valid date'),
    effectiveTo: z
      .string()
      .refine((value) => value === '' || !Number.isNaN(new Date(value).getTime()), 'Enter a valid date'),
    note: z.string().trim().max(200, 'Note must be 200 characters or fewer'),
  })
  .refine(
    (values) => !values.effectiveTo || new Date(values.effectiveTo) > new Date(values.effectiveFrom),
    { message: 'Effective to must be after effective from', path: ['effectiveTo'] },
  )

type RuleFormValues = z.infer<typeof ruleFormSchema>

const FINANCE_TABLE_PAGE_SIZE = 10

const EMPTY_RULE_FORM: RuleFormValues = {
  code: '',
  eventType: EVENT_TYPES[0] ?? '',
  productId: '',
  ratePercent: '',
  effectiveFrom: DEFAULT_RANGE.to,
  effectiveTo: '',
  note: '',
}

export function RulesPanel({ canManage }: { canManage: boolean }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [page, setPage] = useState(1)

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<RuleFormValues>({
    resolver: zodResolver(ruleFormSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: EMPTY_RULE_FORM,
  })

  const rulesQuery = useQuery({
    queryKey: ['finance', 'commission-rules'],
    queryFn: () => listCommissionRules({ limit: 100 }),
  })

  const productsQuery = useQuery({
    queryKey: ['products', 'all'],
    queryFn: () => fetchProducts('ALL'),
  })
  const products = productsQuery.data ?? []
  const productNameById = new Map(products.map((product) => [product.id, product.name]))

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ['finance', 'commission-rules'] })

  const createMutation = useMutation({
    mutationFn: (values: RuleFormValues) =>
      createCommissionRule({
        code: values.code,
        eventType: values.eventType,
        ...(values.productId ? { productId: values.productId } : {}),
        rateBps: Math.round(Number(values.ratePercent) * 100),
        effectiveFrom: new Date(values.effectiveFrom).toISOString(),
        ...(values.effectiveTo ? { effectiveTo: new Date(values.effectiveTo).toISOString() } : {}),
        ...(values.note ? { note: values.note } : {}),
      }),
    onSuccess: () => {
      toast.success('Commission rule created.')
      setDialogOpen(false)
      reset(EMPTY_RULE_FORM)
      void invalidate()
    },
    onError: (error) => toast.error((error as Error).message),
  })

  const transitionMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'activate' | 'retire' }) =>
      setCommissionRuleStatus(id, action),
    onSuccess: () => {
      toast.success('Rule status updated.')
      void invalidate()
    },
    onError: (error) => toast.error((error as Error).message),
  })

  const rules = rulesQuery.data ?? []
  const pageCount = Math.max(1, Math.ceil(rules.length / FINANCE_TABLE_PAGE_SIZE))
  const safePage = Math.min(page, pageCount)
  const pagedRules = rules.slice(
    (safePage - 1) * FINANCE_TABLE_PAGE_SIZE,
    safePage * FINANCE_TABLE_PAGE_SIZE,
  )

  return (
    <SectionCard
      title="Commission rules"
      subtitle="Versioned accrual rules matched to platform events."
      actions={
        canManage ? (
          <Button variant="contained" onClick={() => setDialogOpen(true)}>
            New rule
          </Button>
        ) : undefined
      }
    >
        {rulesQuery.isError ? (
          <Alert severity="error">{(rulesQuery.error as Error).message}</Alert>
        ) : null}
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Code</TableCell>
              <TableCell>v</TableCell>
              <TableCell>Status</TableCell>
              <TableCell>Event</TableCell>
              <TableCell>Rate</TableCell>
              <TableCell>Effective</TableCell>
              <TableCell>Product</TableCell>
              {canManage ? <TableCell align="right">Actions</TableCell> : null}
            </TableRow>
          </TableHead>
          <TableBody>
            {pagedRules.map((rule) => (
              <TableRow key={rule.id}>
                <TableCell>{rule.code}</TableCell>
                <TableCell>{rule.version}</TableCell>
                <TableCell>
                  <StatusChip status={rule.status} />
                </TableCell>
                <TableCell>{rule.eventType}</TableCell>
                <TableCell>{(rule.rateBps / 100).toFixed(2)}%</TableCell>
                <TableCell>{formatEffectiveRange(rule.effectiveFrom, rule.effectiveTo)}</TableCell>
                <TableCell>
                  {rule.productId
                    ? (productNameById.get(rule.productId) ?? rule.productId)
                    : 'All products'}
                </TableCell>
                {canManage ? (
                  <TableCell align="right">
                    {rule.status === 'DRAFT' ? (
                      <Button
                        size="small"
                        onClick={() => transitionMutation.mutate({ id: rule.id, action: 'activate' })}
                      >
                        Activate
                      </Button>
                    ) : null}
                    {rule.status === 'ACTIVE' ? (
                      <Button
                        size="small"
                        color="warning"
                        onClick={() => transitionMutation.mutate({ id: rule.id, action: 'retire' })}
                      >
                        Retire
                      </Button>
                    ) : null}
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
            {rules.length === 0 && !rulesQuery.isPending ? (
              <TableRow>
                <TableCell colSpan={canManage ? 8 : 7}>
                  <Typography variant="body2" color="text.secondary">
                    No commission rules configured yet.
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

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>New commission rule</DialogTitle>
        <DialogContent>
          <Stack
            spacing={2}
            sx={{ mt: 1 }}
            component="form"
            onSubmit={handleSubmit((values) => createMutation.mutate(values))}
            noValidate
          >
            <TextField
              fullWidth
              label="Code"
              required
              slotProps={{ htmlInput: { maxLength: 50 } }}
              {...register('code')}
              error={Boolean(errors.code)}
              helperText={errors.code?.message}
            />
            <Controller
              name="eventType"
              control={control}
              render={({ field }) => (
                <FormControl fullWidth error={Boolean(errors.eventType)}>
                  <InputLabel>Event type</InputLabel>
                  <Select label="Event type" {...field}>
                    {EVENT_TYPES.map((type) => (
                      <MenuItem key={type} value={type}>
                        {type}
                      </MenuItem>
                    ))}
                  </Select>
                  {errors.eventType ? (
                    <Typography variant="caption" color="error" sx={{ mt: 0.5, ml: 1.5 }}>
                      {errors.eventType.message}
                    </Typography>
                  ) : (
                    <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, ml: 1.5, display: 'block' }}>
                      Only events with a commission basis accrue ledger entries: coverage activations/renewals (premium), claim decisions (payable/approved amount), prior-auth decisions, and succeeded payments.
                    </Typography>
                  )}
                </FormControl>
              )}
            />
            <Controller
              name="productId"
              control={control}
              render={({ field }) => (
                <FormControl fullWidth error={Boolean(errors.productId)}>
                  <InputLabel>Product</InputLabel>
                  <Select label="Product" {...field}>
                    <MenuItem value="">All products</MenuItem>
                    {products.map((product) => (
                      <MenuItem key={product.id} value={product.id}>
                        {product.name} ({product.code})
                      </MenuItem>
                    ))}
                  </Select>
                  {errors.productId ? (
                    <Typography variant="caption" color="error" sx={{ mt: 0.5, ml: 1.5 }}>
                      {errors.productId.message}
                    </Typography>
                  ) : null}
                </FormControl>
              )}
            />
            <TextField
              fullWidth
              label="Rate (%)"
              type="number"
              required
              {...register('ratePercent')}
              onKeyDown={numberFieldKeyDown()}
              slotProps={{ htmlInput: { min: 0.01, max: 1000, step: 0.01 } }}
              error={Boolean(errors.ratePercent)}
              helperText={
                errors.ratePercent?.message ??
                'Commission paid to the attributed agent, as a % of the event amount (e.g. 2.5% of premium). Stored as basis points: 2.5 → 250 bps.'
              }
            />
            <TextField
              fullWidth
              label="Effective from"
              type="datetime-local"
              required
              {...register('effectiveFrom')}
              error={Boolean(errors.effectiveFrom)}
              helperText={errors.effectiveFrom?.message}
              slotProps={{ inputLabel: { shrink: true } }}
            />
            <TextField
              fullWidth
              label="Effective to (optional)"
              type="datetime-local"
              {...register('effectiveTo')}
              error={Boolean(errors.effectiveTo)}
              helperText={errors.effectiveTo?.message}
              slotProps={{ inputLabel: { shrink: true } }}
            />
            <TextField
              fullWidth
              label="Note (optional)"
              slotProps={{ htmlInput: { maxLength: 200 } }}
              {...register('note')}
              error={Boolean(errors.note)}
              helperText={errors.note?.message}
              multiline
              minRows={2}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button
            type="button"
            variant="contained"
            disabled={isSubmitting || createMutation.isPending}
            onClick={handleSubmit((values) => createMutation.mutate(values))}
          >
            Create draft rule
          </Button>
        </DialogActions>
      </Dialog>
    </SectionCard>
  )
}
