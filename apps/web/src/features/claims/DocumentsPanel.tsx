import {
  Alert,
  Box,
  Button,
  Chip,
  Collapse,
  IconButton,
  List,
  ListItem,
  ListItemText,
  Stack,
  Typography,
} from '@mui/material'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import {
  documentSchema,
  documentsResponseSchema,
  uploadDocumentRequestSchema,
  type DocumentSubjectType,
  type PlatformDocument,
} from '@ehim/contracts'
import { fetchAuthorizedBlob, fetchAuthorizedJson } from '@/shared/lib/http'
import { formatDateTimeIN } from '@/shared/lib/format'
import { useToast } from '@/shared/components/toastContext'

const ACCEPTED_TYPES = ['application/pdf', 'image/jpeg', 'image/png']
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024

async function fetchSubjectDocuments(
  subjectType: DocumentSubjectType,
  subjectId: string,
): Promise<PlatformDocument[]> {
  const body = await fetchAuthorizedJson(
    `/api/v1/documents?subjectType=${subjectType}&subjectId=${encodeURIComponent(subjectId)}`,
  )
  return documentsResponseSchema.parse(body).documents
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      /* v8 ignore next -- readAsDataURL always produces a string result */
      const result = String(reader.result ?? '')
      const comma = result.indexOf(',')
      resolve(result.slice(comma + 1))
    }
    reader.onerror = () => reject(new Error('Could not read the selected file'))
    reader.readAsDataURL(file)
  })
}

function statusColor(status: PlatformDocument['status']) {
  if (status === 'CLEAN') return 'success'
  if (status === 'QUARANTINED') return 'error'
  return 'warning'
}

export function DocumentsPanel({
  subjectType,
  subjectId,
  uploadLabel = 'Upload evidence',
  uploadDisabled = false,
}: {
  subjectType: DocumentSubjectType
  subjectId: string
  uploadLabel?: string
  uploadDisabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const toast = useToast()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const queryClient = useQueryClient()

  const documentsQuery = useQuery({
    queryKey: ['documents', subjectType, subjectId],
    queryFn: () => fetchSubjectDocuments(subjectType, subjectId),
    enabled: open,
  })

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      const contentBase64 = await fileToBase64(file)
      return fetchAuthorizedJson('/api/v1/documents', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify(
          uploadDocumentRequestSchema.parse({
            subjectType,
            subjectId,
            fileName: file.name,
            contentType: file.type,
            contentBase64,
          }),
        ),
      }).then((body) => documentSchema.parse(body))
    },
    onSuccess: () => {
      toast.success('Document uploaded')
      void queryClient.invalidateQueries({ queryKey: ['documents', subjectType, subjectId] })
    },
    onError: (error) => toast.error(error.message),
  })

  const download = async (doc: PlatformDocument) => {
    try {
      const blob = await fetchAuthorizedBlob(`/api/v1/documents/${doc.id}/content`)
      const url = URL.createObjectURL(blob)
      const anchor = window.document.createElement('a')
      anchor.href = url
      anchor.download = doc.fileName
      anchor.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Download failed')
    }
  }

  const onFileSelected = (file: File | undefined) => {
    if (!file) return
    if (!ACCEPTED_TYPES.includes(file.type)) {
      toast.error('Only PDF, JPEG, and PNG files can be uploaded')
      return
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      toast.error('File exceeds the 5 MB upload limit')
      return
    }
    uploadMutation.mutate(file)
    /* v8 ignore next -- the file input stays mounted inside the collapse */
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const documents = documentsQuery.data ?? []

  return (
    <Box sx={{ mt: 1 }}>
      <Button size="small" onClick={() => setOpen((value) => !value)}>
        {open ? 'Hide documents' : 'Documents'}
      </Button>
      <Collapse in={open}>
        <Stack spacing={1} sx={{ mt: 1, pl: 1 }}>
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPTED_TYPES.join(',')}
            hidden
            onChange={(event) => onFileSelected(event.target.files?.[0])}
          />
          {!uploadDisabled && (
          <Box>
            <Button
              size="small"
              variant="outlined"
              disabled={uploadMutation.isPending}
              onClick={() => fileInputRef.current?.click()}
            >
              {uploadMutation.isPending ? 'Uploading…' : uploadLabel}
            </Button>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
              Accepted: PDF, JPEG or PNG · max 5 MB
            </Typography>
          </Box>
          )}
          {documentsQuery.isPending && (
            <Typography variant="body2" color="text.secondary">
              Loading documents…
            </Typography>
          )}
          {documentsQuery.isError && (
            <Alert severity="error">{documentsQuery.error.message}</Alert>
          )}
          {documents.length === 0 && documentsQuery.isSuccess && (
            <Typography variant="body2" color="text.secondary">
              No documents attached yet.
            </Typography>
          )}
          <List dense disablePadding>
            {documents.map((doc) => (
              <ListItem
                key={doc.id}
                disableGutters
                secondaryAction={
                  <IconButton
                    size="small"
                    aria-label={`Download ${doc.fileName}`}
                    onClick={() => void download(doc)}
                    disabled={doc.status === 'QUARANTINED'}
                  >
                    Download
                  </IconButton>
                }
              >
                <ListItemText
                  primary={
                    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                      <Typography variant="body2">{doc.fileName}</Typography>
                      <Chip
                        size="small"
                        color={statusColor(doc.status)}
                        label={doc.status}
                      />
                    </Stack>
                  }
                  secondary={
                    <>
                      {`${doc.reference} · ${formatDateTimeIN(doc.createdAt)}`}
                      {doc.verification && (
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          sx={{ display: 'block', whiteSpace: 'pre-line' }}
                        >
                          {`Verification (${doc.verification.verdict}, ${Math.round(
                            doc.verification.confidence,
                          )}%): ${doc.verification.summary}`}
                          {doc.verification.flags.length > 0 &&
                            `\nFlags: ${doc.verification.flags.join('; ')}`}
                        </Typography>
                      )}
                    </>
                  }
                />
              </ListItem>
            ))}
          </List>
        </Stack>
      </Collapse>
    </Box>
  )
}
