import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  ListItemText,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import {
  staffRoles,
  type StaffRole,
} from '@ehim/contracts'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Controller, useForm } from 'react-hook-form'
import { z } from 'zod'
import { provisionAdminUser } from './api'
import { useToast } from '@/shared/components/toastContext'

// AGENT logins are created through /agents registration, which links the
// account to the agent profile automatically — not via staff invite.
const ALL_ROLES = staffRoles.filter((role) => role !== 'AGENT')

const provisionSchema = z.object({
  displayName: z.string().trim().min(1, 'Full name is required').max(100, 'Full name is too long'),
  email: z.email('Enter a valid email address'),
  role: z.string().min(1, 'Select a role'),
})

type ProvisionFormValues = z.infer<typeof provisionSchema>

export function ProvisionUserDialog({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const toast = useToast()

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ProvisionFormValues>({
    resolver: zodResolver(provisionSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: { displayName: '', email: '', role: '' },
  })

  const createMutation = useMutation({
    mutationFn: (values: ProvisionFormValues) =>
      provisionAdminUser({
        email: values.email.trim(),
        displayName: values.displayName,
        role: values.role as StaffRole,
      }),
    onSuccess: () => {
      toast.success('User provisioned.')
      onClose()
      reset()
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] })
    },
    onError: (error) => toast.error((error as Error).message),
  })

  function onProvision(values: ProvisionFormValues) {
    createMutation.mutate(values)
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Invite staff member</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField
            label="Full name"
            required
            fullWidth
            {...register('displayName')}
            error={Boolean(errors.displayName)}
            helperText={errors.displayName?.message}
          />
          <TextField
            label="Email"
            type="email"
            required
            fullWidth
            {...register('email')}
            error={Boolean(errors.email)}
            helperText={errors.email?.message}
          />
          <Controller
            name="role"
            control={control}
            render={({ field }) => (
              <FormControl fullWidth error={Boolean(errors.role)}>
                <InputLabel>Role</InputLabel>
                <Select
                  label="Role"
                  displayEmpty
                  {...field}
                  renderValue={(selected) => (selected === '' ? <em>Select a role</em> : selected)}
                >
                  {ALL_ROLES.map((role) => (
                    <MenuItem key={role} value={role}>
                      <ListItemText primary={role} />
                    </MenuItem>
                  ))}
                </Select>
                {errors.role ? (
                  <Typography variant="caption" color="error" sx={{ mt: 0.5, ml: 1.5 }}>
                    {errors.role.message}
                  </Typography>
                ) : null}
              </FormControl>
            )}
          />
          <Typography variant="caption" color="text.secondary">
            The member receives an email with a secure link to set their own password. The
            account activates once they accept the invite — no credentials are shared here.
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="contained"
          disabled={isSubmitting || createMutation.isPending}
          onClick={handleSubmit(onProvision)}
        >
          {createMutation.isPending ? 'Sending invite…' : 'Send invite'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
