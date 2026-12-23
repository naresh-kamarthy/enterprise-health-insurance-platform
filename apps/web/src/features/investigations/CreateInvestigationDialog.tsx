import {
  investigationSubjectTypeSchema,
  type InvestigationSubjectType,
} from '@ehim/contracts'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Typography,
} from '@mui/material'
import { createInvestigation } from './api'
import { useToast } from '@/shared/components/toastContext'
import { DialogSection } from '@/shared/components/dialogUi'

const DISPLAY_FONT = '"Sora", Inter, sans-serif'

const createInvestigationFormSchema = z.object({
  subjectType: investigationSubjectTypeSchema,
  subjectId: z.string().trim().min(1, 'Subject ID is required').max(100, 'Subject ID is too long'),
})

type CreateInvestigationFormValues = z.infer<typeof createInvestigationFormSchema>

const SUBJECT_TYPE_LABELS: Record<InvestigationSubjectType, string> = {
  CLAIM: 'Claim',
  PRIOR_AUTHORIZATION: 'Prior authorization',
}

function SubjectOption({ label }: { label: string }) {
  const [reference, ...rest] = label.split(' · ')
  return (
    <Box sx={{ py: 0.25 }}>
      <Typography
        sx={{
          fontFamily: DISPLAY_FONT,
          fontWeight: 700,
          fontSize: '0.85rem',
          color: '#101828',
          lineHeight: 1.3,
        }}
      >
        {reference}
      </Typography>
      {rest.length > 0 ? (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
          {rest.join(' · ')}
        </Typography>
      ) : null}
    </Box>
  )
}

export function CreateInvestigationDialog({
  open,
  onClose,
  subjectOptionsByType,
  subjectsLoading,
  onCreated,
}: {
  open: boolean
  onClose: () => void
  subjectOptionsByType: Record<InvestigationSubjectType, { id: string; label: string }[]>
  subjectsLoading: boolean
  onCreated: (id: string) => void
}) {
  const toast = useToast()
  const queryClient = useQueryClient()

  const {
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<CreateInvestigationFormValues>({
    resolver: zodResolver(createInvestigationFormSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: { subjectType: 'CLAIM', subjectId: '' },
  })
  const watchedSubjectType = useWatch({ control, name: 'subjectType' })
  const subjectOptions = subjectOptionsByType[watchedSubjectType] ?? []

  const createMutation = useMutation({
    mutationFn: createInvestigation,
    onSuccess: (created) => {
      toast.success('Investigation created.')
      onClose()
      reset()
      onCreated(created.id)
      void queryClient.invalidateQueries({ queryKey: ['investigations'] })
    },
    onError: (error) => toast.error((error as Error).message),
  })

  const submit = handleSubmit((values) => {
    createMutation.mutate(values)
  })

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>
        New investigation
        <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 400, mt: 0.5 }}>
          Open a fraud or document-signal review against a claim or prior authorization.
          Recommendations stay advisory — claim decisions remain with examiners.
        </Typography>
      </DialogTitle>
      <DialogContent>
        <Stack
          spacing={2}
          sx={{ mt: 1 }}
          component="form"
          onSubmit={submit}
          noValidate
        >
          <DialogSection title="Subject" caption="What this investigation is opened against.">
            <Stack spacing={2}>
              <Controller
                name="subjectType"
                control={control}
                render={({ field }) => (
                  <FormControl fullWidth size="small">
                    <InputLabel>Subject type</InputLabel>
                    <Select
                      label="Subject type"
                      {...field}
                      onChange={(e) => {
                        field.onChange(e)
                        setValue('subjectId', '')
                      }}
                    >
                      {(['CLAIM', 'PRIOR_AUTHORIZATION'] as const).map((type) => (
                        <MenuItem key={type} value={type}>
                          {SUBJECT_TYPE_LABELS[type]}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                )}
              />
              <Controller
                name="subjectId"
                control={control}
                render={({ field }) => (
                  <FormControl fullWidth size="small" required error={Boolean(errors.subjectId)}>
                    <InputLabel>Claim or authorization</InputLabel>
                    <Select label="Claim or authorization" {...field}>
                      {subjectOptions.map((option) => (
                        <MenuItem key={option.id} value={option.id}>
                          <SubjectOption label={option.label} />
                        </MenuItem>
                      ))}
                    </Select>
                    <Typography
                      variant="caption"
                      color={errors.subjectId ? 'error' : 'text.secondary'}
                      sx={{ mt: 0.5, ml: 1.5, display: 'block' }}
                    >
                      {errors.subjectId?.message ??
                        (subjectsLoading
                          ? 'Loading subjects…'
                          : subjectOptions.length === 0
                            ? 'No claims or prior authorizations available.'
                            : `${subjectOptions.length} available — subjects with an open investigation are hidden.`)}
                    </Typography>
                  </FormControl>
                )}
              />
            </Stack>
          </DialogSection>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          type="button"
          variant="contained"
          disabled={isSubmitting || createMutation.isPending}
          onClick={submit}
        >
          {createMutation.isPending ? 'Creating…' : 'Create investigation'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
