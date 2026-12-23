import type { Agent } from '@ehim/contracts'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
} from '@mui/material'
import { createAgent } from './api'
import { fetchAdminUsers, provisionAdminUser } from '../admin/api'
import { isValidDate, isValidPhoneNumber, phoneFieldKeyDown, VALIDATION_RULES } from '@/shared/components/formUtils'
import { FormDatePicker } from '@/shared/components/FormDatePicker'
import { useToast } from '@/shared/components/toastContext'

const agentFormSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter the agent full name').max(200, 'Name is too long'),
  email: z
    .string()
    .trim()
    .min(1, 'Email is required')
    .max(320, 'Email is too long')
    .refine((value) => VALIDATION_RULES.email(value), 'Enter a valid email address'),
  phone: z
    .string()
    .trim()
    .min(1, 'Phone number is required')
    .refine(
      isValidPhoneNumber,
      'Phone number must be 5-20 digits (optional leading +)',
    ),
  licenseNumber: z.string().trim().min(3, 'License number is required').max(100, 'License number is too long'),
  licenseExpiry: z
    .string()
    .refine((value) => value !== '' && isValidDate(value), 'License expiry is required'),
  agencyId: z.string().trim().max(100, 'Agency ID is too long'),
  parentAgentId: z.string().trim().max(100, 'Parent agent ID is too long'),
  territory: z.string().trim().max(120, 'Territory is too long'),
})

type AgentFormValues = z.infer<typeof agentFormSchema>

const EMPTY_AGENT_FORM: AgentFormValues = {
  fullName: '',
  email: '',
  phone: '',
  licenseNumber: '',
  licenseExpiry: '',
  agencyId: '',
  parentAgentId: '',
  territory: '',
}

export function CreateAgentDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean
  onClose: () => void
  onCreated: (agent: Agent) => void
}) {
  const toast = useToast()

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<AgentFormValues>({
    resolver: zodResolver(agentFormSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: EMPTY_AGENT_FORM,
  })

  const mutation = useMutation({
    mutationFn: async (values: AgentFormValues) => {
      // Email is required by the form schema — always provision the AGENT
      // login (sends the invite email) and link the profile via userId.
      let userId: string
      try {
        const user = await provisionAdminUser({
          email: values.email,
          displayName: values.fullName,
          role: 'AGENT',
        })
        userId = user.id
      } catch (error) {
        // Email already registered — link the agent to the existing
        // account instead of failing (covers retries after partial
        // failures where the login was created but the profile wasn't).
        const existing = (await fetchAdminUsers()).find(
          (user) => user.email === values.email && user.roles.includes('AGENT'),
        )
        if (!existing) throw error
        userId = existing.id
      }
      return createAgent({
        fullName: values.fullName,
        licenseNumber: values.licenseNumber,
        userId,
        email: values.email,
        phone: values.phone,
        licenseExpiry: values.licenseExpiry,
        ...(values.agencyId ? { agencyId: values.agencyId } : {}),
        ...(values.parentAgentId ? { parentAgentId: values.parentAgentId } : {}),
        ...(values.territory ? { territory: values.territory } : {}),
      })
    },
    onSuccess: (agent) => {
      toast.success('Agent registered.')
      reset(EMPTY_AGENT_FORM)
      onCreated(agent)
      onClose()
    },
    onError: (err) => toast.error((err as Error).message),
  })

  function onSubmit(values: AgentFormValues) {
    mutation.mutate(values)
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Register agent</DialogTitle>
      <DialogContent>
        <Stack
          spacing={2}
          sx={{ mt: 1 }}
          component="form"
          onSubmit={handleSubmit(onSubmit)}
          noValidate
        >
          <TextField
            fullWidth
            label="Full name"
            required
            {...register('fullName')}
            error={Boolean(errors.fullName)}
            helperText={errors.fullName?.message}
          />
          <TextField
            fullWidth
            label="Email"
            type="email"
            required
            {...register('email')}
            error={Boolean(errors.email)}
            helperText={
              errors.email?.message ??
              'Creates the agent login account and sends an invite link.'
            }
          />
          <TextField
            fullWidth
            label="Phone"
            required
            {...register('phone')}
            onKeyDown={phoneFieldKeyDown}
            slotProps={{ htmlInput: { inputMode: 'tel' } }}
            error={Boolean(errors.phone)}
            helperText={errors.phone?.message}
          />
          <TextField
            fullWidth
            label="License number"
            required
            {...register('licenseNumber')}
            error={Boolean(errors.licenseNumber)}
            helperText={errors.licenseNumber?.message}
          />
          <FormDatePicker
            name="licenseExpiry"
            control={control}
            label="License expiry"
            required
            error={Boolean(errors.licenseExpiry)}
            helperText={errors.licenseExpiry?.message}
          />
          <TextField
            fullWidth
            label="Agency ID (optional)"
            {...register('agencyId')}
            error={Boolean(errors.agencyId)}
            helperText={errors.agencyId?.message}
          />
          <TextField
            fullWidth
            label="Parent agent ID (optional)"
            {...register('parentAgentId')}
            error={Boolean(errors.parentAgentId)}
            helperText={errors.parentAgentId?.message}
          />
          <TextField
            fullWidth
            label="Territory (optional)"
            {...register('territory')}
            error={Boolean(errors.territory)}
            helperText={errors.territory?.message}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          type="button"
          variant="contained"
          disabled={isSubmitting || mutation.isPending}
          onClick={handleSubmit(onSubmit)}
        >
          Register agent
        </Button>
      </DialogActions>
    </Dialog>
  )
}
