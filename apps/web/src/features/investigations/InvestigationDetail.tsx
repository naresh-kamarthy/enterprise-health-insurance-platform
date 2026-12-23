import {
  type ClaimSignal,
  type Investigation,
  type InvestigationOutcome,
  type InvestigationRecommendation,
  type InvestigationSignalDisposition,
} from '@ehim/contracts'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import {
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
import {
  addInvestigationFinding,
  closeInvestigation,
  setInvestigationRecommendation,
  startInvestigation,
} from './api'
import { formatDateTimeIN } from '@/shared/lib/format'
import { actorLabel, DISPOSITIONS, OUTCOMES, RECOMMENDATIONS, shortId } from './investigationUi'
import {
  closeFormSchema,
  findingFormSchema,
  recommendationFormSchema,
} from './investigationSchemas'
import { SectionCard, StatusChip } from '@/shared/components/ui'
import { useToast } from '@/shared/components/toastContext'

export function InvestigationDetail({
  investigation,
  memberName,
  subjectLabel,
  providerName,
  viewerSubject,
  userNameById,
  subjectSignals,
  canAct,
  onUpdated,
  embedded = false,
}: {
  investigation: Investigation
  memberName?: string
  subjectLabel?: string
  providerName?: string
  viewerSubject?: string
  userNameById?: Map<string, string>
  subjectSignals?: ClaimSignal[]
  canAct: boolean
  onUpdated: (next: Investigation) => void
  embedded?: boolean
}) {
  const [findingNote, setFindingNote] = useState('')
  const [signalId, setSignalId] = useState('')
  const [signalDisposition, setSignalDisposition] =
    useState<InvestigationSignalDisposition>('ACKNOWLEDGED')
  const [recommendation, setRecommendation] = useState<InvestigationRecommendation>('NONE')
  const [recommendationNote, setRecommendationNote] = useState('')
  const [outcome, setOutcome] = useState<InvestigationOutcome>('CLEARED')
  const [closeNote, setCloseNote] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const toast = useToast()

  const run = useMutation({
    mutationFn: async (action: () => Promise<Investigation>) => action(),
    onSuccess: (next) => {
      toast.success('Investigation updated.')
      setFieldErrors({})
      setFindingNote('')
      setSignalId('')
      setRecommendationNote('')
      setCloseNote('')
      onUpdated(next)
    },
    onError: (error) => toast.error((error as Error).message),
  })

  function fieldError(path: string) {
    return fieldErrors[path]
  }

  function handleAddFinding() {
    const parsed = findingFormSchema.safeParse({ note: findingNote, signalId })
    if (!parsed.success) {
      const next: Record<string, string> = {}
      for (const issue of parsed.error.issues) {
        next[issue.path[0] as string] = issue.message
      }
      setFieldErrors(next)
      return
    }
    setFieldErrors({})
    run.mutate(() =>
      addInvestigationFinding(investigation.id, {
        note: parsed.data.note,
        ...(parsed.data.signalId
          ? { signalId: parsed.data.signalId, signalDisposition }
          : {}),
      }),
    )
  }

  function handleSetRecommendation() {
    const parsed = recommendationFormSchema.safeParse({ recommendation, note: recommendationNote })
    if (!parsed.success) {
      /* v8 ignore next -- zod always reports at least one issue with a message */
      setFieldErrors({ recommendationNote: parsed.error.issues[0]?.message ?? 'Invalid note' })
      return
    }
    setFieldErrors({})
    run.mutate(() =>
      setInvestigationRecommendation(investigation.id, {
        recommendation: parsed.data.recommendation,
        ...(parsed.data.note ? { note: parsed.data.note } : {}),
      }),
    )
  }

  function handleClose() {
    const parsed = closeFormSchema.safeParse({ outcome, note: closeNote })
    if (!parsed.success) {
      /* v8 ignore next -- zod always reports at least one issue with a message */
      setFieldErrors({ closeNote: parsed.error.issues[0]?.message ?? 'Invalid note' })
      return
    }
    setFieldErrors({})
    run.mutate(() =>
      closeInvestigation(investigation.id, {
        outcome: parsed.data.outcome,
        ...(parsed.data.note ? { note: parsed.data.note } : {}),
      }),
    )
  }

  const closed = investigation.status === 'CLOSED'
  const open = investigation.status !== 'CLOSED'

  const chips = (
    <>
      <StatusChip status={investigation.status} />
      <Chip size="small" variant="outlined" label={investigation.subjectType.replace(/_/g, ' ')} />
      {investigation.outcome ? (
        <Chip size="small" variant="outlined" color="success" label={`Outcome: ${investigation.outcome}`} />
      ) : null}
    </>
  )

  const detailContent = (
    <>
        <Typography variant="subtitle2">Findings ({investigation.findings.length})</Typography>
        <List dense disablePadding>
          {investigation.findings.map((finding) => (
            <ListItem key={finding.id} disableGutters>
              <ListItemText
                primary={finding.note}
                secondary={`${formatDateTimeIN(finding.createdAt)} · ${actorLabel(finding.authorId, viewerSubject, userNameById)}${
                  finding.signalId
                    ? ` · signal ${finding.signalId}${finding.signalDisposition ? ` (${finding.signalDisposition})` : ''}`
                    : ''
                }`}
              />
            </ListItem>
          ))}
          {investigation.findings.length === 0 ? (
            <ListItem disableGutters>
              <ListItemText
                primary={
                  <Typography variant="body2" color="text.secondary">
                    No findings recorded yet.
                  </Typography>
                }
              />
            </ListItem>
          ) : null}
        </List>

        <Typography variant="subtitle2" sx={{ mt: 2 }}>
          Recommendation: {investigation.recommendation}
          {investigation.recommendationNote ? ` — ${investigation.recommendationNote}` : ''}
        </Typography>

        <Typography variant="subtitle2" sx={{ mt: 2 }}>
          Status history
        </Typography>
        <List dense disablePadding>
          {investigation.statusHistory.map((entry, index) => (
            <ListItem key={`${entry.changedAt}-${index}`} disableGutters>
              <ListItemText
                primary={`${entry.status} · ${formatDateTimeIN(entry.changedAt)} · ${actorLabel(entry.changedBy, viewerSubject, userNameById)}`}
                secondary={entry.note ?? undefined}
              />
            </ListItem>
          ))}
        </List>

        {canAct && open ? (
          <Stack spacing={2} sx={{ mt: 2 }}>
            {investigation.status === 'OPEN' ? (
              <Button
                variant="contained"
                sx={{ alignSelf: 'flex-start' }}
                disabled={run.isPending}
                onClick={() => run.mutate(() => startInvestigation(investigation.id))}
              >
                Start investigation
              </Button>
            ) : null}

            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ alignItems: { md: 'flex-start' } }}>
              <TextField
                label="New finding note"
                value={findingNote}
                onChange={(e) => {
                  setFindingNote(e.target.value)
                  if (fieldErrors.note) setFieldErrors((prev) => ({ ...prev, note: '' }))
                }}
                error={Boolean(fieldError('note'))}
                helperText={
                  fieldError('note') ||
                  `${findingNote.length}/1000 characters`
                }
                fullWidth
                multiline
                minRows={2}
                slotProps={{ htmlInput: { maxLength: 1000 } }}
              />
              <FormControl sx={{ minWidth: 260 }}>
                <InputLabel>Signal (optional)</InputLabel>
                <Select
                  label="Signal (optional)"
                  value={signalId}
                  disabled={!subjectSignals || subjectSignals.length === 0}
                  onChange={(e) => {
                    setSignalId(e.target.value)
                    if (fieldErrors.signalId) setFieldErrors((prev) => ({ ...prev, signalId: '' }))
                  }}
                >
                  <MenuItem value="">None</MenuItem>
                  {(subjectSignals ?? []).map((signal) => (
                    <MenuItem key={signal.id} value={signal.id}>
                      {signal.type} · {Math.round(signal.confidence * 100)}% · {signal.status}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl sx={{ minWidth: 180 }}>
                <InputLabel>Signal disposition</InputLabel>
                <Select
                  label="Signal disposition"
                  value={signalDisposition}
                  onChange={(e) =>
                    setSignalDisposition(e.target.value as InvestigationSignalDisposition)
                  }
                >
                  {DISPOSITIONS.map((d) => (
                    <MenuItem key={d} value={d}>
                      {d}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <Button
                variant="outlined"
                disabled={run.isPending}
                onClick={handleAddFinding}
              >
                Add finding
              </Button>
            </Stack>

            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <FormControl sx={{ minWidth: 240 }}>
                <InputLabel>Recommendation</InputLabel>
                <Select
                  label="Recommendation"
                  value={recommendation}
                  onChange={(e) =>
                    setRecommendation(e.target.value as InvestigationRecommendation)
                  }
                >
                  {RECOMMENDATIONS.map((r) => (
                    <MenuItem key={r} value={r}>
                      {r}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <TextField
                label="Recommendation note (optional)"
                value={recommendationNote}
                onChange={(e) => {
                  setRecommendationNote(e.target.value)
                  if (fieldErrors.recommendationNote) {
                    setFieldErrors((prev) => ({ ...prev, recommendationNote: '' }))
                  }
                }}
                error={Boolean(fieldError('recommendationNote'))}
                helperText={
                  fieldError('recommendationNote') || `${recommendationNote.length}/500`
                }
                fullWidth
                slotProps={{ htmlInput: { maxLength: 500 } }}
              />
              <Button
                variant="outlined"
                disabled={run.isPending}
                onClick={handleSetRecommendation}
              >
                Set recommendation
              </Button>
            </Stack>

            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <FormControl sx={{ minWidth: 200 }}>
                <InputLabel>Outcome</InputLabel>
                <Select
                  label="Outcome"
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value as InvestigationOutcome)}
                >
                  {OUTCOMES.map((o) => (
                    <MenuItem key={o} value={o}>
                      {o}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <TextField
                label="Close note (optional)"
                value={closeNote}
                onChange={(e) => {
                  setCloseNote(e.target.value)
                  if (fieldErrors.closeNote) setFieldErrors((prev) => ({ ...prev, closeNote: '' }))
                }}
                error={Boolean(fieldError('closeNote'))}
                helperText={fieldError('closeNote') || `${closeNote.length}/500`}
                fullWidth
                slotProps={{ htmlInput: { maxLength: 500 } }}
              />
              <Button
                variant="contained"
                color="warning"
                disabled={run.isPending}
                onClick={handleClose}
              >
                Close investigation
              </Button>
            </Stack>
          </Stack>
        ) : null}
        {closed && investigation.outcome ? (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
            This investigation is closed with outcome {investigation.outcome}.
          </Typography>
        ) : null}
    </>
  )

  if (embedded) {
    return (
      <Box>
        <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', mb: 2 }}>
          {chips}
        </Stack>
        {detailContent}
      </Box>
    )
  }

  return (
    <SectionCard
      title={investigation.reference}
      subtitle={`${investigation.subjectType} ${subjectLabel ?? shortId(investigation.subjectId)} · member ${memberName ?? investigation.memberId}${
        investigation.providerId ? ` · provider ${providerName ?? shortId(investigation.providerId)}` : ''
      }${investigation.assignedTo ? ` · assigned to ${actorLabel(investigation.assignedTo, viewerSubject, userNameById)}` : ' · unassigned'}`}
      actions={chips}
    >
      {detailContent}
    </SectionCard>
  )
}
