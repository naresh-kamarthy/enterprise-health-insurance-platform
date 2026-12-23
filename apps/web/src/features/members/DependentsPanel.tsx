import {
  dependentRelationshipSchema,
  memberGenderSchema,
} from '@ehim/contracts'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Controller, useForm } from 'react-hook-form'
import { z } from 'zod'
import {
  Box,
  Button,
  Chip,
  FormControl,
  Grid,
  InputLabel,
  List,
  ListItemText,
  MenuItem,
  Select,
  Stack,
  TextField,
} from '@mui/material'
import {
  addDependent,
  fetchDependents,
  removeDependent,
} from './api'
import { DocumentsPanel } from '../claims/DocumentsPanel'
import { AsyncState, SectionCard } from '@/shared/components/ui'
import { isFutureDate, isValidDate } from '@/shared/components/formUtils'
import { formatDateIN } from '@/shared/lib/format'
import { FormDatePicker } from '@/shared/components/FormDatePicker'
import { useToast } from '@/shared/components/toastContext'

const dependentFormSchema = z.object({
  fullName: z.string().trim().min(1, 'Full name is required').max(200, 'Full name is too long'),
  relationship: dependentRelationshipSchema,
  dateOfBirth: z
    .string()
    .min(1, 'Date of birth is required')
    .refine(isValidDate, 'Enter a valid date')
    .refine((value) => !isFutureDate(value), 'Date of birth cannot be in the future'),
  gender: memberGenderSchema,
})

type DependentFormValues = z.infer<typeof dependentFormSchema>

export function DependentsPanel() {
  const queryClient = useQueryClient()
  const toast = useToast()
  const dependentsQuery = useQuery({
    queryKey: ['members', 'me', 'dependents'],
    queryFn: fetchDependents,
  })

  const {
    register: registerDependent,
    control: dependentControl,
    handleSubmit: handleDependentSubmit,
    reset: resetDependentForm,
    formState: { errors: dependentErrors, isSubmitting: isDependentSubmitting },
  } = useForm<DependentFormValues>({
    resolver: zodResolver(dependentFormSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: {
      fullName: '',
      relationship: 'SPOUSE',
      dateOfBirth: '',
      gender: 'UNDISCLOSED',
    },
  })

  const addDependentMutation = useMutation({
    mutationFn: addDependent,
    onSuccess: () => {
      toast.success('Dependent added.')
      resetDependentForm()
      void queryClient.invalidateQueries({ queryKey: ['members', 'me', 'dependents'] })
    },
    onError: (error) => toast.error((error as Error).message),
  })

  const removeDependentMutation = useMutation({
    mutationFn: removeDependent,
    onSuccess: () => {
      toast.success('Dependent removed.')
      void queryClient.invalidateQueries({ queryKey: ['members', 'me', 'dependents'] })
    },
    onError: (error) => toast.error((error as Error).message),
  })

  const dependents = (dependentsQuery.data ?? []).filter((d) => d.status === 'ACTIVE')

  return (
    <Grid container spacing={3}>
      <Grid size={{ xs: 12, lg: 6 }}>
      <SectionCard
        title="Add family dependent"
        subtitle="Spouse, child, or parent — included in quotes and cover."
      >
          <Stack
            component="form"
            spacing={2}
            onSubmit={handleDependentSubmit((values) =>
              addDependentMutation.mutate({
                fullName: values.fullName,
                relationship: values.relationship,
                dateOfBirth: values.dateOfBirth,
                gender: values.gender,
              }),
            )}
            noValidate
          >
            <TextField
              label="Dependent full name"
              required
              fullWidth
              size="small"
              {...registerDependent('fullName')}
              error={Boolean(dependentErrors.fullName)}
              helperText={dependentErrors.fullName?.message}
            />
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <Controller
                name="relationship"
                control={dependentControl}
                render={({ field }) => (
                  <FormControl fullWidth size="small">
                    <InputLabel id="dep-rel-label">Relationship</InputLabel>
                    <Select labelId="dep-rel-label" label="Relationship" {...field}>
                      <MenuItem value="SPOUSE">Spouse</MenuItem>
                      <MenuItem value="CHILD">Child</MenuItem>
                      <MenuItem value="PARENT">Parent</MenuItem>
                      <MenuItem value="OTHER">Other</MenuItem>
                    </Select>
                  </FormControl>
                )}
              />
              <FormDatePicker
                name="dateOfBirth"
                control={dependentControl}
                label="Date of birth"
                required
                disableFuture
                error={Boolean(dependentErrors.dateOfBirth)}
                helperText={dependentErrors.dateOfBirth?.message}
              />
              <Controller
                name="gender"
                control={dependentControl}
                render={({ field }) => (
                  <FormControl fullWidth size="small">
                    <InputLabel id="dep-gender-label">Gender</InputLabel>
                    <Select labelId="dep-gender-label" label="Gender" {...field}>
                      <MenuItem value="MALE">Male</MenuItem>
                      <MenuItem value="FEMALE">Female</MenuItem>
                      <MenuItem value="OTHER">Other</MenuItem>
                      <MenuItem value="UNDISCLOSED">Undisclosed</MenuItem>
                    </Select>
                  </FormControl>
                )}
              />
            </Stack>

            <Box>
              <Button
                type="submit"
                variant="contained"
                disabled={isDependentSubmitting || addDependentMutation.isPending}
              >
                {addDependentMutation.isPending ? 'Adding…' : 'Add dependent'}
              </Button>
            </Box>
          </Stack>
      </SectionCard>
      </Grid>

      <Grid size={{ xs: 12, lg: 6 }}>
      <SectionCard
        title="Covered dependents"
        subtitle={`${dependents.length} active ${dependents.length === 1 ? 'dependent' : 'dependents'} on your profile.`}
        actions={
          dependents.length > 0 ? (
            <Chip size="small" color="primary" variant="outlined" label={String(dependents.length)} />
          ) : undefined
        }
      >
        <AsyncState
          isPending={dependentsQuery.isPending}
          isError={dependentsQuery.isError}
          error={dependentsQuery.error}
          isEmpty={dependents.length === 0}
          emptyTitle="No active dependents"
          emptyDescription="Add a spouse, child, or parent to include them in quotes and coverage."
        >
          <Box
            sx={{
              maxHeight: 420,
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
            }}
          >
          <List dense disablePadding>
            {dependents.map((dep) => (
              <Box
                key={dep.id}
                sx={{ py: 1, borderBottom: '1px solid #f1f5f9', '&:last-child': { borderBottom: 0 } }}
              >
                <Stack
                  direction="row"
                  spacing={1}
                  sx={{ alignItems: 'center', justifyContent: 'space-between' }}
                >
                  <ListItemText
                    primary={`${dep.fullName} (${dep.relationship})`}
                    secondary={`DOB ${formatDateIN(dep.dateOfBirth)} · ${dep.gender}`}
                  />
                  <Button
                    size="small"
                    color="error"
                    disabled={removeDependentMutation.isPending}
                    onClick={() => removeDependentMutation.mutate(dep.id)}
                  >
                    Remove
                  </Button>
                </Stack>
                <DocumentsPanel
                  subjectType="DEPENDENT"
                  subjectId={dep.id}
                  uploadLabel="Upload identity document"
                />
              </Box>
            ))}
          </List>
          </Box>
        </AsyncState>
      </SectionCard>
      </Grid>
    </Grid>
  )
}
