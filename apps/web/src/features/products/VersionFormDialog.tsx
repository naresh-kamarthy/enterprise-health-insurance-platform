import AddIcon from '@mui/icons-material/Add'
import DeleteIcon from '@mui/icons-material/Delete'
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import { dependentRelationshipSchema } from '@ehim/contracts'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Controller, useFieldArray, useForm } from 'react-hook-form'
import { createPlanVersion } from './api'
import { numberFieldKeyDown } from '@/shared/components/formUtils'
import { FormDatePicker } from '@/shared/components/FormDatePicker'
import { useToast } from '@/shared/components/toastContext'
import {
  EMPTY_VERSION_FORM,
  versionFormSchema,
  type VersionFormValues,
} from './formSchemas'
import { DialogSection } from '@/shared/components/dialogUi'

export function VersionFormDialog({
  productId,
  productSumInsured,
  onClose,
  onCreated,
}: {
  productId: string
  productSumInsured: number
  onClose: () => void
  onCreated: () => void
}) {
  const queryClient = useQueryClient()
  const toast = useToast()

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<VersionFormValues>({
    resolver: zodResolver(versionFormSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: EMPTY_VERSION_FORM,
  })

  const ageBandsArray = useFieldArray({ control, name: 'ageBands' })
  const dependentLoadingsArray = useFieldArray({
    control,
    name: 'dependentLoadings',
  })

  const createVersionMutation = useMutation({
    mutationFn: (values: VersionFormValues) =>
      createPlanVersion(productId, {
        effectiveFrom: values.effectiveFrom,
        benefitRules: {
          sumInsured: productSumInsured,
          roomRentCapPerDay: 5000,
          copayPercent: Number(values.copayPercent),
          exclusions: ['Cosmetic procedures unless medically necessary'],
        },
        eligibilityRules: {
          minEntryAge: Number(values.minEntryAge),
          maxEntryAge: Number(values.maxEntryAge),
          maxChildAge:
            values.maxChildAge === '' ? null : Number(values.maxChildAge),
          allowedRelationships: ['SELF', 'SPOUSE', 'CHILD', 'PARENT'],
          waitingPeriodDays: Number(values.waitingDays),
        },
        premiumRules: {
          basePremiumPaise: Math.round(Number(values.basePremiumRupees) * 100),
          ageBandLoadings: values.ageBands.map((band) => ({
            minAge: Number(band.minAge),
            maxAge: Number(band.maxAge),
            loadingBps: Math.round(Number(band.loadingPercent) * 100),
          })),
          dependentLoadings: values.dependentLoadings.map((loading) => ({
            relationship: loading.relationship,
            loadingBps: Math.round(Number(loading.loadingPercent) * 100),
          })),
          familyFloaterDiscountBps: Math.round(Number(values.floaterDiscountPercent) * 100),
          gstBps: Math.round(Number(values.gstPercent) * 100),
        },
      }),
    onSuccess: () => {
      toast.success('Draft version created.')
      onCreated()
      reset()
      void queryClient.invalidateQueries({ queryKey: ['products', productId, 'versions'] })
    },
    onError: (error) => toast.error((error as Error).message),
  })

  const submit = handleSubmit((values) => createVersionMutation.mutate(values))

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>
        Create draft plan version
        <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 400, mt: 0.5 }}>
          Versioned benefit, eligibility, and premium rules — saved as a draft until activated.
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
          <DialogSection title="Version">
            <FormDatePicker
              name="effectiveFrom"
              control={control}
              label="Effective from"
              required
              disablePast
              error={Boolean(errors.effectiveFrom)}
              helperText={errors.effectiveFrom?.message}
            />
          </DialogSection>

          <DialogSection
            title="Benefit rules"
            caption="Copay and waiting period applied when members claim."
          >
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              label="Copay (%)"
              type="number"
              size="small"
              fullWidth
              required
              {...register('copayPercent')}
              onKeyDown={numberFieldKeyDown()}
              slotProps={{ htmlInput: { min: 0, max: 100, step: 0.01 } }}
              error={Boolean(errors.copayPercent)}
              helperText={errors.copayPercent?.message}
            />
            <TextField
              label="Waiting period (days)"
              type="number"
              size="small"
              fullWidth
              required
              {...register('waitingDays')}
              onKeyDown={numberFieldKeyDown({ integer: true })}
              slotProps={{ htmlInput: { min: 0, max: 3650, step: 1 } }}
              error={Boolean(errors.waitingDays)}
              helperText={errors.waitingDays?.message}
            />
          </Stack>
          </DialogSection>

          <DialogSection
            title="Eligibility"
            caption="Entry-age rules for primary members and covered dependents."
          >
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              label="Min entry age"
              type="number"
              size="small"
              fullWidth
              required
              {...register('minEntryAge')}
              onKeyDown={numberFieldKeyDown({ integer: true })}
              slotProps={{ htmlInput: { min: 0, max: 120, step: 1 } }}
              error={Boolean(errors.minEntryAge)}
              helperText={errors.minEntryAge?.message}
            />
            <TextField
              label="Max entry age"
              type="number"
              size="small"
              fullWidth
              required
              {...register('maxEntryAge')}
              onKeyDown={numberFieldKeyDown({ integer: true })}
              slotProps={{ htmlInput: { min: 0, max: 120, step: 1 } }}
              error={Boolean(errors.maxEntryAge)}
              helperText={errors.maxEntryAge?.message}
            />
            <TextField
              label="Max child age (optional)"
              type="number"
              size="small"
              fullWidth
              {...register('maxChildAge')}
              onKeyDown={numberFieldKeyDown({ integer: true })}
              slotProps={{ htmlInput: { min: 0, max: 120, step: 1 } }}
              error={Boolean(errors.maxChildAge)}
              helperText={errors.maxChildAge?.message}
            />
          </Stack>
          </DialogSection>

          <DialogSection
            title="Premium & tax"
            caption="Annual base premium before age-band and dependent loadings."
          >
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              label="Base premium (INR)"
              type="number"
              size="small"
              fullWidth
              required
              {...register('basePremiumRupees')}
              onKeyDown={numberFieldKeyDown()}
              slotProps={{ htmlInput: { min: 0.01, step: 0.01 } }}
              error={Boolean(errors.basePremiumRupees)}
              helperText={errors.basePremiumRupees?.message}
            />
            <TextField
              label="GST (%)"
              type="number"
              size="small"
              fullWidth
              required
              {...register('gstPercent')}
              onKeyDown={numberFieldKeyDown()}
              slotProps={{ htmlInput: { min: 0, max: 100, step: 0.01 } }}
              error={Boolean(errors.gstPercent)}
              helperText={errors.gstPercent?.message}
            />
            <TextField
              label="Family floater discount (%)"
              type="number"
              size="small"
              fullWidth
              required
              {...register('floaterDiscountPercent')}
              onKeyDown={numberFieldKeyDown()}
              slotProps={{ htmlInput: { min: 0, max: 100, step: 0.01 } }}
              error={Boolean(errors.floaterDiscountPercent)}
              helperText={
                errors.floaterDiscountPercent?.message ??
                'Applied to family floater plans with 2+ members'
              }
            />
          </Stack>
          </DialogSection>

          <DialogSection
            title="Age-band loadings"
            caption="Surcharge on the base premium for members in each age range. Leave empty for a flat premium."
          >
          <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'flex-end', mb: 1 }}>
            <Button
              size="small"
              variant="outlined"
              startIcon={<AddIcon />}
              onClick={() =>
                ageBandsArray.append({ minAge: '', maxAge: '', loadingPercent: '' })
              }
            >
              Add band
            </Button>
          </Stack>
          {ageBandsArray.fields.map((field, index) => (
            <Stack key={field.id} direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
              <TextField
                label="Min age"
                type="number"
                size="small"
                sx={{ width: 110 }}
                {...register(`ageBands.${index}.minAge`)}
                onKeyDown={numberFieldKeyDown({ integer: true })}
                slotProps={{ htmlInput: { min: 0, max: 120, step: 1 } }}
                error={Boolean(errors.ageBands?.[index]?.minAge)}
                helperText={errors.ageBands?.[index]?.minAge?.message}
              />
              <TextField
                label="Max age"
                type="number"
                size="small"
                sx={{ width: 110 }}
                {...register(`ageBands.${index}.maxAge`)}
                onKeyDown={numberFieldKeyDown({ integer: true })}
                slotProps={{ htmlInput: { min: 0, max: 120, step: 1 } }}
                error={Boolean(errors.ageBands?.[index]?.maxAge)}
                helperText={errors.ageBands?.[index]?.maxAge?.message}
              />
              <TextField
                label="Loading (%)"
                type="number"
                size="small"
                sx={{ flex: 1 }}
                {...register(`ageBands.${index}.loadingPercent`)}
                onKeyDown={numberFieldKeyDown()}
                slotProps={{ htmlInput: { min: 0, max: 1000, step: 0.01 } }}
                error={Boolean(errors.ageBands?.[index]?.loadingPercent)}
                helperText={errors.ageBands?.[index]?.loadingPercent?.message}
              />
              <IconButton
                size="small"
                aria-label="Remove age band"
                onClick={() => ageBandsArray.remove(index)}
                sx={{ mt: 0.5 }}
              >
                <DeleteIcon fontSize="small" />
              </IconButton>
            </Stack>
          ))}
          </DialogSection>

          <DialogSection
            title="Dependent loadings"
            caption="Extra premium per covered dependent by relationship. Leave empty for no dependent surcharge."
          >
          <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'flex-end', mb: 1 }}>
            <Button
              size="small"
              variant="outlined"
              startIcon={<AddIcon />}
              onClick={() =>
                dependentLoadingsArray.append({ relationship: 'SPOUSE', loadingPercent: '' })
              }
            >
              Add loading
            </Button>
          </Stack>
          {dependentLoadingsArray.fields.map((field, index) => (
            <Stack key={field.id} direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
              <Controller
                name={`dependentLoadings.${index}.relationship`}
                control={control}
                render={({ field: relField }) => (
                  <FormControl size="small" sx={{ minWidth: 140 }}>
                    <InputLabel id={`dep-rel-${index}-label`}>Relationship</InputLabel>
                    <Select
                      labelId={`dep-rel-${index}-label`}
                      label="Relationship"
                      {...relField}
                    >
                      {dependentRelationshipSchema.options.map((relationship) => (
                        <MenuItem key={relationship} value={relationship}>
                          {relationship}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                )}
              />
              <TextField
                label="Loading (%)"
                type="number"
                size="small"
                sx={{ flex: 1 }}
                {...register(`dependentLoadings.${index}.loadingPercent`)}
                onKeyDown={numberFieldKeyDown()}
                slotProps={{ htmlInput: { min: 0, max: 1000, step: 0.01 } }}
                error={Boolean(errors.dependentLoadings?.[index]?.loadingPercent)}
                helperText={errors.dependentLoadings?.[index]?.loadingPercent?.message}
              />
              <IconButton
                size="small"
                aria-label="Remove dependent loading"
                onClick={() => dependentLoadingsArray.remove(index)}
                sx={{ mt: 0.5 }}
              >
                <DeleteIcon fontSize="small" />
              </IconButton>
            </Stack>
          ))}
          </DialogSection>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          type="button"
          variant="contained"
          disabled={isSubmitting || createVersionMutation.isPending}
          onClick={submit}
        >
          {createVersionMutation.isPending ? 'Saving…' : 'Create draft'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
