import { Box, Button, Stack, TextField } from '@mui/material'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'
import type { CoverageClaimSummary } from '@ehim/contracts'
import { useAuthStore } from '../auth/authStore'
import { registerClaim } from './api'
import { SectionCard } from '@/shared/components/ui'
import { CoveragePicker } from '@/shared/components/CoveragePicker'
import { ProviderPicker } from '@/shared/components/ProviderPicker'
import { FormDatePicker } from '@/shared/components/FormDatePicker'
import { isValidDate, numberFieldKeyDown, parseProcedureCodes } from '@/shared/components/formUtils'
import { useToast } from '@/shared/components/toastContext'
import { PatientSelect } from './PatientSelect'
import { resolveCoveredMember } from './coveredMember'
import { useState } from 'react'

const claimFormSchema = z
  .object({
    coverageId: z.string().trim().min(1, 'Select a coverage'),
    serviceDateFrom: z
      .string()
      .min(1, 'Service start date is required')
      .refine(isValidDate, 'Enter a valid date'),
    serviceDateTo: z
      .string()
      .refine((value) => value === '' || isValidDate(value), 'Enter a valid date'),
    claimedRupees: z
      .string()
      .trim()
      .min(1, 'Claimed amount is required')
      .refine(
        (value) => Number.isFinite(Number(value)) && Number(value) >= 0.01,
        'Enter an amount of at least ₹0.01',
      ),
    procedureCodes: z
      .string()
      .trim()
      .refine((value) => {
        const codes = parseProcedureCodes(value)
        return codes.length <= 20 && codes.every((code) => code.length <= 20)
      }, 'Provide up to 20 procedure codes, each 20 characters or fewer'),
    description: z.string().trim().max(2000, 'Description is too long'),
  })
  .refine(
    (values) => !values.serviceDateTo || values.serviceDateTo >= values.serviceDateFrom,
    { message: 'End date must be on or after the start date', path: ['serviceDateTo'] },
  )

type ClaimFormValues = z.infer<typeof claimFormSchema>

export function ClaimForm({ onCreated }: { onCreated: () => void }) {
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ClaimFormValues>({
    resolver: zodResolver(claimFormSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: {
      coverageId: '',
      serviceDateFrom: '',
      serviceDateTo: '',
      claimedRupees: '',
      procedureCodes: '',
      description: '',
    },
  })

  const claimedAmount = useWatch({ control, name: 'claimedRupees' })
  const estimatePaise =
    Number(claimedAmount) > 0 ? Math.round(Number(claimedAmount) * 100) : undefined

  const [coverageSummary, setCoverageSummary] = useState<CoverageClaimSummary | undefined>()
  const [patientRef, setPatientRef] = useState('')
  const isProviderStaff = Boolean(
    useAuthStore((state) => state.principal?.roles.includes('PROVIDER_STAFF')),
  )
  const [providerId, setProviderId] = useState('')
  const coveredMembers = coverageSummary?.members ?? []
  const selectedMember = resolveCoveredMember(coveredMembers, patientRef)

  const toast = useToast()
  const mutation = useMutation({
    mutationFn: registerClaim,
    onSuccess: (data) => {
      toast.success(`Registered ${data.reference} — status ${data.status}`)
      reset()
      onCreated()
    },
    onError: (error) => toast.error((error as Error).message),
  })

  function onSubmit(values: ClaimFormValues) {
    const codes = parseProcedureCodes(values.procedureCodes)
    mutation.mutate({
      coverageId: values.coverageId,
      ...(providerId ? { providerId } : {}),
      serviceDateFrom: values.serviceDateFrom,
      ...(values.serviceDateTo ? { serviceDateTo: values.serviceDateTo } : {}),
      claimedAmountPaise: Math.round(Number(values.claimedRupees) * 100),
      ...(selectedMember
        ? {
            coveredMember: {
              memberRef: selectedMember.memberRef,
              fullName: selectedMember.fullName,
              relationship: selectedMember.relationship,
            },
          }
        : {}),
      ...(codes.length > 0 ? { procedureCodes: codes } : {}),
      ...(values.description ? { description: values.description } : {}),
    })
  }

  return (
    <SectionCard title="Register medical claim">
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
                  setPatientRef('')
                }}
                label="Coverage"
                error={Boolean(errors.coverageId)}
                helperText={errors.coverageId?.message}
                estimatePaise={estimatePaise}
                onSummaryChange={setCoverageSummary}
              />
            )}
          />
          {!isProviderStaff && <ProviderPicker providerId={providerId} onChange={setProviderId} />}
          <PatientSelect
            members={coveredMembers}
            selectedMember={selectedMember}
            onChange={setPatientRef}
          />
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <FormDatePicker
              name="serviceDateFrom"
              control={control}
              label="Service from"
              required
              error={Boolean(errors.serviceDateFrom)}
              helperText={errors.serviceDateFrom?.message}
            />
            <FormDatePicker
              name="serviceDateTo"
              control={control}
              label="Service to (optional)"
              error={Boolean(errors.serviceDateTo)}
              helperText={errors.serviceDateTo?.message}
            />
          </Stack>
          <TextField
            size="small"
            required
            type="number"
            label="Claimed amount (INR)"
            {...register('claimedRupees')}
            onKeyDown={numberFieldKeyDown()}
            slotProps={{ htmlInput: { min: 0.01, step: 0.01 } }}
            error={Boolean(errors.claimedRupees)}
            helperText={errors.claimedRupees?.message}
          />
          <TextField
            size="small"
            label="Procedure codes (comma-separated, optional)"
            {...register('procedureCodes')}
            error={Boolean(errors.procedureCodes)}
            helperText={errors.procedureCodes?.message}
          />
          <TextField
            size="small"
            multiline
            minRows={2}
            label="Description (optional)"
            {...register('description')}
            error={Boolean(errors.description)}
            helperText={errors.description?.message}
          />
          <Box>
            <Button
              type="submit"
              variant="contained"
              disabled={isSubmitting || mutation.isPending}
            >
              {mutation.isPending ? 'Registering…' : 'Register claim'}
            </Button>
          </Box>
      </Stack>
    </SectionCard>
  )
}
