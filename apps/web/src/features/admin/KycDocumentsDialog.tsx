import {
  Alert,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Typography,
} from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import type { AdminUser } from '@ehim/contracts'
import { fetchDocumentContent, fetchUserKycDocuments } from './api'
import { useToast } from '@/shared/components/toastContext'

export function KycDocumentsDialog({
  user,
  onClose,
}: {
  user: AdminUser | null
  onClose: () => void
}) {
  const toast = useToast()

  const kycDocsQuery = useQuery({
    queryKey: ['user-kyc-documents', user?.id],
    queryFn: () => fetchUserKycDocuments(user!.id),
    enabled: user !== null,
  })

  async function openDocument(documentId: string) {
    try {
      const blob = await fetchDocumentContent(documentId)
      window.open(URL.createObjectURL(blob), '_blank', 'noopener')
    } catch (error) {
      toast.error((error as Error).message)
    }
  }

  return (
    <Dialog open={user !== null} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>KYC documents — {user?.displayName}</DialogTitle>
      <DialogContent>
        {kycDocsQuery.isPending ? (
          <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
            Loading documents…
          </Typography>
        ) : kycDocsQuery.isError ? (
          <Alert severity="error" sx={{ my: 1 }}>
            {(kycDocsQuery.error as Error).message}
          </Alert>
        ) : /* v8 ignore next -- data is defined once pending and error states are excluded */
        (kycDocsQuery.data ?? []).length === 0 ? (
          <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
            No identity documents uploaded yet.
          </Typography>
        ) : (
          <Stack spacing={1} sx={{ mt: 1 }}>
            {/* v8 ignore next -- data is defined once pending and error states are excluded */}
            {(kycDocsQuery.data ?? []).map((doc) => (
              <Stack
                key={doc.id}
                direction="row"
                spacing={1}
                sx={{
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  border: 1,
                  borderColor: 'divider',
                  borderRadius: 2,
                  px: 1.5,
                  py: 1,
                }}
              >
                <Stack spacing={0.25} sx={{ minWidth: 0 }}>
                  <Typography variant="body2" noWrap sx={{ fontWeight: 500 }}>
                    {doc.fileName}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {doc.subjectType === 'MEMBER_PROFILE' ? 'Member profile' : 'Dependent'} ·{' '}
                    {(doc.sizeBytes / 1024).toFixed(0)} KB ·{' '}
                    {new Date(doc.createdAt).toLocaleString()}
                  </Typography>
                </Stack>
                <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', flexShrink: 0 }}>
                  <Chip
                    size="small"
                    color={doc.status === 'CLEAN' ? 'success' : doc.status === 'QUARANTINED' ? 'error' : 'warning'}
                    label={doc.status}
                    title={
                      doc.verification
                        ? `${doc.verification.verdict} (${Math.round(doc.verification.confidence)}%): ${doc.verification.summary}`
                        : undefined
                    }
                  />
                  <Button size="small" variant="outlined" onClick={() => void openDocument(doc.id)}>
                    View
                  </Button>
                </Stack>
              </Stack>
            ))}
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  )
}
