import {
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
  TextField,
  Typography,
} from '@mui/material'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Controller, useForm, useWatch } from 'react-hook-form'
import type { HealthPlanProduct } from '@ehim/contracts'
import { createProduct } from './api'
import { numberFieldKeyDown } from '@/shared/components/formUtils'
import { useToast } from '@/shared/components/toastContext'
import {
  EMPTY_PRODUCT_FORM,
  productFormSchema,
  type ProductFormValues,
} from './formSchemas'
import { DialogSection } from '@/shared/components/dialogUi'

export function ProductFormDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void
  onCreated: (product: HealthPlanProduct) => void
}) {
  const queryClient = useQueryClient()
  const toast = useToast()

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ProductFormValues>({
    resolver: zodResolver(productFormSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: EMPTY_PRODUCT_FORM,
  })

  const descriptionLength = useWatch({ control, name: 'description' })?.length ?? 0

  const createProductMutation = useMutation({
    mutationFn: createProduct,
    onSuccess: (created) => {
      toast.success('Plan created.')
      onCreated(created)
      reset()
      void queryClient.invalidateQueries({ queryKey: ['products'] })
    },
    onError: (error) => toast.error((error as Error).message),
  })

  const submit = handleSubmit((values) =>
    createProductMutation.mutate({
      code: values.code,
      name: values.name,
      description: values.description || null,
      coverageType: values.coverageType,
      sumInsured: Number(values.sumInsured),
      deductible: values.deductible === '' ? 0 : Number(values.deductible),
      status: values.status,
    }),
  )

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>
        Create health plan
        <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 400, mt: 0.5 }}>
          Define the product shell — benefit, eligibility, and premium rules are authored as
          plan versions.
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
          <DialogSection title="Plan identity">
            <Stack spacing={2}>
          <Controller
            name="code"
            control={control}
            render={({ field }) => (
              <TextField
                label="Product code"
                placeholder="CARE_FLOATER_5L"
                size="small"
                fullWidth
                required
                value={field.value}
                onChange={(event) => field.onChange(event.target.value.toUpperCase())}
                onBlur={field.onBlur}
                name={field.name}
                inputRef={field.ref}
                error={Boolean(errors.code)}
                helperText={errors.code?.message}
              />
            )}
          />
          <TextField
            label="Plan name"
            size="small"
            fullWidth
            required
            {...register('name')}
            error={Boolean(errors.name)}
            helperText={errors.name?.message}
          />
          <TextField
            label="Description"
            size="small"
            multiline
            rows={3}
            fullWidth
            {...register('description')}
            slotProps={{ htmlInput: { maxLength: 2000 } }}
            error={Boolean(errors.description)}
            helperText={
              errors.description?.message ??
              `${descriptionLength}/2000 characters`
            }
          />
            </Stack>
          </DialogSection>
          <DialogSection title="Coverage">
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <Controller
              name="coverageType"
              control={control}
              render={({ field }) => (
                <FormControl fullWidth size="small">
                  <InputLabel id="new-cov-type-label">Coverage type</InputLabel>
                  <Select labelId="new-cov-type-label" label="Coverage type" {...field}>
                    <MenuItem value="FAMILY_FLOATER">Family floater</MenuItem>
                    <MenuItem value="INDIVIDUAL">Individual</MenuItem>
                  </Select>
                </FormControl>
              )}
            />
            <Controller
              name="status"
              control={control}
              render={({ field }) => (
                <FormControl fullWidth size="small">
                  <InputLabel id="new-prod-status-label">Status</InputLabel>
                  <Select labelId="new-prod-status-label" label="Status" {...field}>
                    <MenuItem value="DRAFT">Draft</MenuItem>
                    <MenuItem value="ACTIVE">Active</MenuItem>
                  </Select>
                </FormControl>
              )}
            />
            </Stack>
          </DialogSection>
          <DialogSection title="Coverage limits" caption="Annual sums applied across plan versions.">
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              label="Sum insured (INR)"
              type="number"
              size="small"
              fullWidth
              required
              {...register('sumInsured')}
              onKeyDown={numberFieldKeyDown()}
              slotProps={{ htmlInput: { min: 0.01, step: 0.01 } }}
              error={Boolean(errors.sumInsured)}
              helperText={errors.sumInsured?.message}
            />
            <TextField
              label="Deductible (INR)"
              type="number"
              size="small"
              fullWidth
              {...register('deductible')}
              onKeyDown={numberFieldKeyDown()}
              slotProps={{ htmlInput: { min: 0, step: 0.01 } }}
              error={Boolean(errors.deductible)}
              helperText={errors.deductible?.message}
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
          disabled={isSubmitting || createProductMutation.isPending}
          onClick={submit}
        >
          {createProductMutation.isPending ? 'Creating…' : 'Create plan'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
