import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Stack,
  Typography,
} from '@mui/material'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import type { Coverage, Payment } from '@ehim/contracts'
import { coverageTypeLabel, formatDateIN, formatINRFromPaise } from '@/shared/lib/format'
import { StatusChip } from '@/shared/components/ui'
import { useToast } from '@/shared/components/toastContext'
import {
  createPayment,
  fetchPaymentProviderConfig,
  getPayment,
  resolveMockPayment,
  verifyPaymentCheckout,
} from './api'
import {
  openRazorpayCheckout,
  type RazorpayCheckoutResponse,
} from './providerCheckout'

const cardSx = {
  border: '1px solid #e2e8f0',
  borderRadius: 2,
  bgcolor: '#f8fafc',
  px: 2,
  py: 1.5,
} as const

const POLL_INTERVAL_MS = 3000
const POLL_TIMEOUT_MS = 120_000

function PremiumBreakdown({ coverage }: { coverage: Coverage }) {
  const premium = coverage.premium
  const rows: Array<{ label: string; valuePaise: number; tone?: 'discount' }> = [
    { label: 'Base premium', valuePaise: premium.basePremiumPaise },
  ]
  if (premium.ageLoadingPaise > 0) {
    rows.push({ label: 'Age loadings', valuePaise: premium.ageLoadingPaise })
  }
  if (premium.dependentLoadingPaise > 0) {
    rows.push({ label: 'Dependent loadings', valuePaise: premium.dependentLoadingPaise })
  }
  if (premium.floaterDiscountPaise > 0) {
    rows.push({ label: 'Floater discount', valuePaise: premium.floaterDiscountPaise, tone: 'discount' })
  }
  rows.push({ label: 'Taxable amount', valuePaise: premium.taxablePaise })
  rows.push({
    label: `GST (${premium.gstBps / 100}%)`,
    valuePaise: premium.gstPaise,
  })

  return (
    <Box sx={cardSx}>
      <Stack spacing={0.75}>
        {rows.map((row) => (
          <Stack key={row.label} direction="row" sx={{ justifyContent: 'space-between' }}>
            <Typography variant="body2" color="text.secondary">
              {row.label}
            </Typography>
            <Typography
              variant="body2"
              sx={row.tone === 'discount' ? { color: 'success.main' } : undefined}
            >
              {row.tone === 'discount' ? '−' : ''}
              {formatINRFromPaise(row.valuePaise)}
            </Typography>
          </Stack>
        ))}
        <Divider sx={{ my: 0.25 }} />
        <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Typography variant="subtitle2">Total premium</Typography>
          <Typography variant="h6" sx={{ fontWeight: 700 }}>
            {formatINRFromPaise(premium.totalPremiumPaise)}
          </Typography>
        </Stack>
      </Stack>
    </Box>
  )
}

function providerLabel(provider: string) {
  return provider === 'mock' ? 'development provider' : `${provider} provider`
}

function PaymentStatusPanel({
  payment,
  awaitingConfirmation,
}: {
  payment: Payment
  awaitingConfirmation: boolean
}) {

  return (
    <Box sx={cardSx}>
      <Stack spacing={1.5}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <Typography variant="subtitle2">
            {formatINRFromPaise(payment.amountPaise)}
          </Typography>
          <Chip size="small" variant="outlined" label={providerLabel(payment.provider)} />
          <StatusChip status={payment.status} />
        </Stack>

        {awaitingConfirmation && payment.status === 'PENDING' && (
          <Alert severity="info" variant="outlined" sx={{ py: 0 }}>
            Waiting for the provider to confirm your payment — this usually takes a few
            seconds. The status updates automatically.
          </Alert>
        )}

        {payment.status === 'PENDING' && payment.provider === 'mock' && (
          <Alert severity="info" variant="outlined" sx={{ py: 0 }}>
            Mock provider is active — this is a development environment. Resolve the payment
            manually to simulate checkout.
          </Alert>
        )}

        {payment.status === 'SUCCEEDED' && (
          <Alert severity="success" variant="outlined" sx={{ py: 0 }}>
            Payment captured. Your premium is now collected and recorded against this policy.
          </Alert>
        )}
        {payment.status === 'FAILED' && (
          <Alert severity="error" variant="outlined" sx={{ py: 0 }}>
            {payment.failureReason ?? 'The payment was declined by the provider.'}
          </Alert>
        )}
        {(payment.status === 'CANCELLED' || payment.status === 'REFUNDED') && (
          <Alert severity="warning" variant="outlined" sx={{ py: 0 }}>
            This payment was {payment.status.toLowerCase()}.
          </Alert>
        )}
      </Stack>
    </Box>
  )
}

export function PremiumPaymentDialog({
  coverage,
  planLabel,
  open,
  onClose,
}: {
  coverage: Coverage | null
  planLabel?: string | undefined
  open: boolean
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [payment, setPayment] = useState<Payment | null>(null)
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false)
  const [checkoutPending, setCheckoutPending] = useState(false)

  const configQuery = useQuery({
    queryKey: ['payments', 'provider-config'],
    queryFn: fetchPaymentProviderConfig,
    staleTime: Number.POSITIVE_INFINITY,
  })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['payments'] })
    void queryClient.invalidateQueries({ queryKey: ['coverages'] })
  }

  const createMutation = useMutation({
    mutationFn: () =>
      /* v8 ignore next -- the pay button is disabled until a coverage is selected */
      createPayment({ coverageId: coverage?.id ?? '', kind: 'PREMIUM' }),
    onSuccess: (data) => {
      setPayment(data)
      invalidate()
      if (data.provider === 'razorpay' && data.status === 'PENDING') {
        void startProviderCheckout(data)
      }
    },
    onError: (error) => toast.error((error as Error).message),
  })

  const resolveMutation = useMutation({
    mutationFn: ({ id, outcome }: { id: string; outcome: 'SUCCEEDED' | 'FAILED' }) =>
      resolveMockPayment(id, outcome),
    onSuccess: (data) => {
      setPayment(data)
      invalidate()
    },
    onError: (error) => toast.error((error as Error).message),
  })

  const verifyMutation = useMutation({
    mutationFn: (vars: {
      paymentId: string
      orderId: string
      providerPaymentId: string
      signature: string
    }) =>
      verifyPaymentCheckout(vars.paymentId, {
        orderId: vars.orderId,
        paymentId: vars.providerPaymentId,
        signature: vars.signature,
      }),
    onSuccess: (data) => {
      setPayment(data)
      invalidate()
      if (data.status === 'PENDING') {
        setAwaitingConfirmation(true)
      }
    },
    onError: (error) => {
      toast.error((error as Error).message)
      setAwaitingConfirmation(true)
    },
  })

  const paymentId = payment?.id
  const paymentStatus = payment?.status
  const paymentProvider = payment?.provider

  useEffect(() => {
    if (
      !paymentId ||
      paymentStatus !== 'PENDING' ||
      paymentProvider === 'mock' ||
      !awaitingConfirmation
    ) {
      return
    }
    let cancelled = false
    const startedAt = Date.now()
    const timer = setInterval(() => {
      if (Date.now() - startedAt > POLL_TIMEOUT_MS) {
        clearInterval(timer)
        return
      }
      getPayment(paymentId)
        .then((latest) => {
          if (!cancelled) setPayment(latest)
        })
        .catch(() => undefined)
    }, POLL_INTERVAL_MS)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [paymentId, paymentStatus, paymentProvider, awaitingConfirmation])

  useEffect(() => {
    if (payment?.status !== 'SUCCEEDED') return
    const timer = setTimeout(() => {
      setPayment(null)
      setAwaitingConfirmation(false)
      createMutation.reset()
      onClose()
    }, 1500)
    return () => clearTimeout(timer)
  }, [payment?.status, onClose, createMutation])

  function handleClose() {
    setPayment(null)
    setAwaitingConfirmation(false)
    createMutation.reset()
    onClose()
  }

  async function startProviderCheckout(target: Payment) {
    const pmt = target
    setCheckoutPending(true)
    try {
      if (pmt.provider === 'razorpay') {
        const config =
          configQuery.data ?? (await configQuery.refetch()).data
        if (!config?.publicKey || !pmt.providerOrderId) {
          throw new Error('Razorpay checkout is not configured')
        }
        await openRazorpayCheckout({
          publicKey: config.publicKey,
          orderId: pmt.providerOrderId,
          amountPaise: pmt.amountPaise,
          name: planLabel ?? 'EHIM',
          description: 'Health insurance premium',
          onSuccess: (response: RazorpayCheckoutResponse) => {
            verifyMutation.mutate({
              paymentId: pmt.id,
              orderId: response.razorpay_order_id,
              providerPaymentId: response.razorpay_payment_id,
              signature: response.razorpay_signature,
            })
          },
          onDismiss: () => setCheckoutPending(false),
        })
      } else {
        /* v8 ignore next -- checkout is only offered for razorpay payments */
        throw new Error('No checkout method available for this provider')
      }
    } catch (error) {
      toast.error((error as Error).message)
      setAwaitingConfirmation(false)
    } finally {
      setCheckoutPending(false)
    }
  }

  const totalPaise = coverage?.premium.totalPremiumPaise ?? 0
  const memberNames = coverage?.members.map((member) => member.fullName) ?? []

  return (
    <Dialog open={open} onClose={handleClose} fullWidth maxWidth="sm">
      <DialogTitle sx={{ pb: 1 }}>Pay premium</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2.5} sx={{ pt: 0.5 }}>
          {coverage && (
            <Box sx={cardSx}>
              <Stack spacing={1}>
                <Stack
                  direction="row"
                  spacing={1}
                  sx={{ alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}
                >
                  <Box>
                    <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                      {planLabel ?? 'Health plan premium'}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {coverageTypeLabel(coverage.coverageType)} · Plan version{' '}
                      {coverage.planVersion}
                    </Typography>
                  </Box>
                  <Chip size="small" color="primary" variant="outlined" label="Annual premium" />
                </Stack>
                <Typography variant="caption" color="text.secondary">
                  Coverage term {formatDateIN(coverage.coverageStart)} –{' '}
                  {formatDateIN(coverage.coverageEnd)}
                </Typography>
                {memberNames.length > 0 && (
                  <Typography variant="caption" color="text.secondary">
                    Covered members: {memberNames.join(', ')}
                  </Typography>
                )}
              </Stack>
            </Box>
          )}

          {coverage && <PremiumBreakdown coverage={coverage} />}

          {!payment && !createMutation.isPending && !createMutation.isError && (
            <Alert severity="info" variant="outlined" sx={{ py: 0 }}>
              A secure payment instruction will be created with the configured provider. You
              will only be charged once the provider confirms the payment.
            </Alert>
          )}

          {createMutation.isPending && (
            <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', color: 'text.secondary' }}>
              <CircularProgress size={18} />
              <Typography variant="body2">Creating secure payment instruction…</Typography>
            </Stack>
          )}

          {createMutation.isError && (
            <Alert severity="error">{(createMutation.error as Error).message}</Alert>
          )}

          {payment && (
            <PaymentStatusPanel
              payment={payment}
              awaitingConfirmation={awaitingConfirmation}
            />
          )}

          {payment?.status === 'PENDING' && payment.provider === 'mock' && (
            <Stack direction="row" spacing={1}>
              <Button
                size="small"
                variant="contained"
                color="success"
                disabled={resolveMutation.isPending}
                onClick={() => resolveMutation.mutate({ id: payment.id, outcome: 'SUCCEEDED' })}
              >
                Simulate successful payment
              </Button>
              <Button
                size="small"
                variant="outlined"
                color="error"
                disabled={resolveMutation.isPending}
                onClick={() => resolveMutation.mutate({ id: payment.id, outcome: 'FAILED' })}
              >
                Simulate failure
              </Button>
            </Stack>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={handleClose}>
          {payment && payment.status !== 'PENDING' ? 'Done' : 'Cancel'}
        </Button>
        {!payment && (
          <Button
            variant="contained"
            size="large"
            disabled={!coverage || createMutation.isPending}
            onClick={() => createMutation.mutate()}
          >
            {createMutation.isPending
              ? 'Creating…'
              : `Pay ${formatINRFromPaise(totalPaise)}`}
          </Button>
        )}
        {payment?.status === 'PENDING' && payment.provider === 'razorpay' && (
          <Button
            variant="contained"
            size="large"
            disabled={checkoutPending || awaitingConfirmation}
            onClick={() => void startProviderCheckout(payment)}
          >
            {checkoutPending
              ? 'Opening checkout…'
              : awaitingConfirmation
                ? 'Awaiting confirmation…'
                : `Pay securely ${formatINRFromPaise(payment.amountPaise)}`}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  )
}
