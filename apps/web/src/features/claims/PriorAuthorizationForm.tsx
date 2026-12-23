import { Box, Button, Stack, TextField } from '@mui/material'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'
import type { CoverageClaimSummary } from '@ehim/contracts'
import { useAuthStore } from '../auth/authStore'
import { submitPriorAuthorization } from './api'
import { SectionCard } from '@/shared/components/ui'
import { CoveragePicker } from '@/shared/components/CoveragePicker'
import { ProviderPicker } from '@/shared/components/ProviderPicker'
import { FormDatePicker } from '@/shared/components/FormDatePicker'
import { isValidDate, numberFieldKeyDown } from '@/shared/components/formUtils'
import { useToast } from '@/shared/components/toastContext'
import { PatientSelect } from './PatientSelect'
import { resolveCoveredMember } from './coveredMember'
import { useState } from 'react'

const paFormSchema = z.object({
  coverageId: z.string().trim().min(1, 'Select a coverage'),
  procedureCode: z.string().trim().min(1, 'Procedure code is required').max(50, 'Procedure code is too long'),
  serviceDate: z
    .string()
    .min(1, 'Service date is required')
    .refine(isValidDate, 'Enter a valid date'),
  amountRupees: z
    .string()
    .trim()
    .refine(
      (value) =>
        value === '' ||
        (Number.isFinite(Number(value)) && Number(value) >= 0.01),
      'Enter an amount of at least ₹0.01',
    ),
})

type PaFormValues = z.infer<typeof paFormSchema>

export function PriorAuthorizationForm({ onCreated }: { onCreated: () => void }) {
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PaFormValues>({
    resolver: zodResolver(paFormSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: { coverageId: '', procedureCode: '', serviceDate: '', amountRupees: '' },
  })

  const requestedAmount = useWatch({ control, name: 'amountRupees' })
  const estimatePaise =
    Number(requestedAmount) > 0 ? Math.round(Number(requestedAmount) * 100) : undefined

  const isProviderStaff = Boolean(
    useAuthStore((state) => state.principal?.roles.includes('PROVIDER_STAFF')),
  )
  const [providerId, setProviderId] = useState('')
  const [paSummary, setPaSummary] = useState<CoverageClaimSummary | undefined>()
  const [paPatientRef, setPaPatientRef] = useState('')
  const paCoveredMembers = paSummary?.members ?? []
  const paSelectedMember = resolveCoveredMember(paCoveredMembers, paPatientRef)

  const toast = useToast()
  const mutation = useMutation({
    mutationFn: submitPriorAuthorization,
    onSuccess: (data) => {
      toast.success(`Submitted ${data.reference} — status ${data.status}`)
      reset()
      onCreated()
    },
    onError: (error) => toast.error((error as Error).message),
  })

  function onSubmit(values: PaFormValues) {
    mutation.mutate({
      coverageId: values.coverageId,
      ...(providerId ? { providerId } : {}),
      procedureCode: values.procedureCode,
      serviceDate: values.serviceDate,
      ...(values.amountRupees
        ? { requestedAmountPaise: Math.round(Number(values.amountRupees) * 100) }
        : {}),
      ...(paSelectedMember
        ? {
            coveredMember: {
              memberRef: paSelectedMember.memberRef,
              fullName: paSelectedMember.fullName,
              relationship: paSelectedMember.relationship,
            },
          }
        : {}),
    })
  }

  return (
    <SectionCard title="New prior-authorization request">
      <Stack
        spacing={2}
        sx={{ maxWidth: 560 }}
        component="form"
        onSubmit={handleSubmit(onSubmit)}
        noValidate
      >
          <Controller
            name="coverageId"
            control={control}
            render={({ field }) => (
              <CoveragePicker
                coverageId={field.value}
                onChange={(value) => {
                  field.onChange(value)
                  setPaPatientRef('')
                }}
                label="Coverage"
                error={Boolean(errors.coverageId)}
                helperText={errors.coverageId?.message}
                estimatePaise={estimatePaise}
                onSummaryChange={setPaSummary}
              />
            )}
          />
          <PatientSelect
            members={paCoveredMembers}
            selectedMember={paSelectedMember}
            onChange={setPaPatientRef}
          />
          {!isProviderStaff && <ProviderPicker providerId={providerId} onChange={setProviderId} />}
          <TextField
            size="small"
            required
            label="Procedure code"
            {...register('procedureCode')}
            error={Boolean(errors.procedureCode)}
            helperText={errors.procedureCode?.message}
          />
          <FormDatePicker
            name="serviceDate"
            control={control}
            label="Service date"
            required
            error={Boolean(errors.serviceDate)}
            helperText={errors.serviceDate?.message}
          />
          <TextField
            size="small"
            label="Requested amount (INR, optional)"
            type="number"
            {...register('amountRupees')}
            onKeyDown={numberFieldKeyDown()}
            slotProps={{ htmlInput: { min: 0.01, step: 0.01 } }}
            error={Boolean(errors.amountRupees)}
            helperText={errors.amountRupees?.message}
          />
          <Box>
            <Button
              type="submit"
              variant="contained"
              disabled={isSubmitting || mutation.isPending}
            >
              {mutation.isPending ? 'Submitting…' : 'Submit request'}
            </Button>
          </Box>
      </Stack>
    </SectionCard>
  )
}
