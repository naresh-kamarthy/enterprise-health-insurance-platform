import {
  Alert,
  Box,
  Button,
  Typography,
} from '@mui/material'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { Coverage } from '@ehim/contracts'
import { fetchRenewalPreview, renewCoverage } from './api'
import { formatDateIN, formatINRFromPaise } from '@/shared/lib/format'
import { isWithinRenewalWindow } from './coverageShared'
import { useToast } from '@/shared/components/toastContext'

export function RenewalPanel({ coverage }: { coverage: Coverage }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [previewRequested, setPreviewRequested] = useState(false)

  const previewQuery = useQuery({
    queryKey: ['coverage', coverage.id, 'renewal-preview'],
    queryFn: () => fetchRenewalPreview(coverage.id),
    enabled: previewRequested,
  })

  const renewMutation = useMutation({
    mutationFn: () => renewCoverage(coverage.id),
    onSuccess: (data) => {
      toast.success(`Renewed as ${data.id}`)
      void queryClient.invalidateQueries({ queryKey: ['coverages'] })
      void queryClient.invalidateQueries({ queryKey: ['coverage'] })
    },
    onError: (error) => toast.error((error as Error).message),
  })

  if (!isWithinRenewalWindow(coverage.coverageEnd)) {
    return null
  }

  if (!previewRequested) {
    return (
      <Button size="small" variant="outlined" onClick={() => setPreviewRequested(true)}>
        Preview renewal
      </Button>
    )
  }

  if (previewQuery.isPending) {
    return <Typography color="text.secondary">Loading renewal preview…</Typography>
  }

  if (previewQuery.isError) {
    return <Alert severity="error">{previewQuery.error.message}</Alert>
  }

  const preview = previewQuery.data
  const newPremium = preview.rating?.premium?.totalPremiumPaise

  return (
    <Box
      sx={{
        p: 1.5,
        borderRadius: '12px',
        bgcolor: '#f8fafc',
        border: '1px solid #eef1f6',
      }}
    >
      <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.83rem' }}>
        New term: {formatDateIN(preview.renewalCoverageStart)} – {formatDateIN(preview.renewalCoverageEnd)}
        {newPremium !== undefined && newPremium !== null &&
          ` · renewal premium ${formatINRFromPaise(newPremium)}`}
      </Typography>
      {!preview.renewable && preview.reason && (
        <Alert severity="warning" variant="outlined" sx={{ mt: 1 }}>
          {preview.reason}
        </Alert>
      )}
      {renewMutation.isSuccess ? (
        <Typography variant="body2" sx={{ mt: 1, fontWeight: 650, color: '#067647' }}>
          Renewed as {renewMutation.data.id}
        </Typography>
      ) : (
        <Box sx={{ mt: 1 }}>
            <Button
              size="small"
              variant="contained"
              disabled={!preview.renewable || renewMutation.isPending}
              onClick={() => renewMutation.mutate()}
            >
              {renewMutation.isPending ? 'Renewing…' : 'Confirm renewal'}
            </Button>
          </Box>
      )}
    </Box>
  )
}
