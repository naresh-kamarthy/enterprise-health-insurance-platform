import { Box, Button, Stack, TextField, Typography } from '@mui/material'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { z } from 'zod'
import type { Coverage } from '@ehim/contracts'
import { formatDateTimeIN } from '@/shared/lib/format'
import { cancelCoverage, reinstateCoverage } from '@/features/coverage/api'
import { useToast } from './toastContext'

const reasonSchema = z.string().trim().max(500, 'Reason must be 500 characters or fewer')

export function PolicyAdminPanel({ coverage }: { coverage: Coverage }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<'cancel' | 'reinstate' | null>(null)

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['coverages'] })
    void queryClient.invalidateQueries({ queryKey: ['coverage'] })
  }

  const cancelMutation = useMutation({
    mutationFn: (validatedReason?: string) => cancelCoverage(coverage.id, validatedReason),
    onSuccess: () => {
      toast.success('Policy cancelled.')
      setConfirming(null)
      setReason('')
      setReasonError(null)
      invalidate()
    },
    onError: (err) => toast.error((err as Error).message),
  })
  const reinstateMutation = useMutation({
    mutationFn: (validatedReason?: string) => reinstateCoverage(coverage.id, validatedReason),
    onSuccess: () => {
      toast.success('Policy reinstated.')
      setConfirming(null)
      setReason('')
      setReasonError(null)
      invalidate()
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const pending = cancelMutation.isPending || reinstateMutation.isPending

  function handleConfirm(action: 'cancel' | 'reinstate') {
    const parsed = reasonSchema.safeParse(reason)
    if (!parsed.success) {
      setReasonError(parsed.error.issues[0]?.message ?? 'Invalid reason')
      return
    }
    setReasonError(null)
    const value = parsed.data || undefined
    if (action === 'cancel') {
      cancelMutation.mutate(value)
    } else {
      reinstateMutation.mutate(value)
    }
  }

  if (coverage.status === 'CANCELLED') {
    return (
      <Stack spacing={1} sx={{ mt: 1 }}>
        <Typography variant="body2" color="text.secondary">
          Cancelled{coverage.cancelledAt ? ` on ${formatDateTimeIN(coverage.cancelledAt)}` : ''}
          {coverage.cancellationReason ? ` — ${coverage.cancellationReason}` : ''}
        </Typography>
        {confirming === 'reinstate' ? (
          <Stack spacing={1}>
            <TextField
              size="small"
              label="Reinstatement reason (optional)"
              value={reason}
              onChange={(e) => {
                setReason(e.target.value)
                if (reasonError) setReasonError(null)
              }}
              error={Boolean(reasonError)}
              helperText={reasonError ?? undefined}
            />
            <Box>
              <Button
                size="small"
                variant="contained"
                color="success"
                disabled={pending}
                onClick={() => handleConfirm('reinstate')}
              >
                {reinstateMutation.isPending ? 'Reinstating…' : 'Confirm reinstatement'}
              </Button>
              <Button size="small" sx={{ ml: 1 }} onClick={() => setConfirming(null)}>
                Back
              </Button>
            </Box>
          </Stack>
        ) : (
          <Box>
            <Button
              size="small"
              variant="outlined"
              color="success"
              onClick={() => setConfirming('reinstate')}
            >
              Reinstate policy
            </Button>
          </Box>
        )}
      </Stack>
    )
  }

  if (coverage.status !== 'ACTIVE') return null

  return (
    <Stack spacing={1} sx={{ mt: 1 }}>
      {confirming === 'cancel' ? (
        <Stack spacing={1}>
          <TextField
            size="small"
            label="Cancellation reason (optional)"
            value={reason}
            onChange={(e) => {
              setReason(e.target.value)
              if (reasonError) setReasonError(null)
            }}
            error={Boolean(reasonError)}
            helperText={reasonError ?? undefined}
          />
          <Box>
            <Button
              size="small"
              variant="contained"
              color="error"
              disabled={pending}
              onClick={() => handleConfirm('cancel')}
            >
              {cancelMutation.isPending ? 'Cancelling…' : 'Confirm cancellation'}
            </Button>
            <Button size="small" sx={{ ml: 1 }} onClick={() => setConfirming(null)}>
              Back
            </Button>
          </Box>
        </Stack>
      ) : (
        <Box>
          <Button
            size="small"
            variant="outlined"
            color="error"
            onClick={() => setConfirming('cancel')}
          >
            Cancel policy
          </Button>
        </Box>
      )}
    </Stack>
  )
}
