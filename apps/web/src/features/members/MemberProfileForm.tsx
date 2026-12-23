import { memberGenderSchema, type MemberProfile } from '@ehim/contracts'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Controller, useForm } from 'react-hook-form'
import { z } from 'zod'
import {
  Button,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import { updateMemberProfile } from './api'
import {
  isFutureDate,
  isValidDate,
  isValidPhoneNumber,
  phoneFieldKeyDown,
} from '@/shared/components/formUtils'
import { FormDatePicker } from '@/shared/components/FormDatePicker'
import { useToast } from '@/shared/components/toastContext'

const profileFormSchema = z
  .object({
    fullName: z.string().trim().min(1, 'Full name is required').max(200, 'Full name is too long'),
    dateOfBirth: z
      .string()
      .min(1, 'Date of birth is required')
      .refine(isValidDate, 'Enter a valid date')
      .refine((value) => !isFutureDate(value), 'Date of birth cannot be in the future'),
    gender: memberGenderSchema,
    email: z
      .string()
      .trim()
      .min(1, 'Email is required')
      .email('Enter a valid email address'),
    phone: z
      .string()
      .trim()
      .min(1, 'Phone number is required')
      .max(20, 'Phone number must be 20 characters or fewer')
      .refine(isValidPhoneNumber, 'Phone number may only contain digits (optional leading +)'),
    line1: z.string().trim().min(1, 'Address line is required').max(200, 'Address line is too long'),
    city: z.string().trim().min(1, 'City is required').max(100, 'City is too long'),
    state: z.string().trim().min(1, 'State is required').max(100, 'State is too long'),
    postalCode: z
      .string()
      .trim()
      .min(1, 'PIN code is required')
      .max(10, 'PIN code is too long')
      .refine((value) => value.length >= 3, 'PIN code must be at least 3 characters'),
  })

type ProfileFormValues = z.infer<typeof profileFormSchema>

function GroupLabel({ children }: { children: string }) {
  return (
    <Typography
      variant="caption"
      component="div"
      sx={{
        fontWeight: 700,
        letterSpacing: '0.09em',
        textTransform: 'uppercase',
        color: 'text.secondary',
        mt: 0.5,
      }}
    >
      {children}
    </Typography>
  )
}

export function MemberProfileForm({ profile, disabled = false }: { profile: MemberProfile; disabled?: boolean }) {
  const queryClient = useQueryClient()
  const toast = useToast()

  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileFormSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: {
      fullName: profile.fullName,
      dateOfBirth: profile.dateOfBirth ?? '',
      gender: profile.gender,
      email: profile.email ?? '',
      phone: profile.phone ?? '',
      line1: profile.address?.line1 ?? '',
      city: profile.address?.city ?? '',
      state: profile.address?.state ?? '',
      postalCode: profile.address?.postalCode ?? '',
    },
  })

  const updateProfileMutation = useMutation({
    mutationFn: updateMemberProfile,
    onSuccess: () => {
      toast.success('Profile updated.')
      void queryClient.invalidateQueries({ queryKey: ['members', 'me'] })
    },
    onError: (error) => toast.error((error as Error).message),
  })

  function onSubmit(values: ProfileFormValues) {
    updateProfileMutation.mutate({
      fullName: values.fullName,
      dateOfBirth: values.dateOfBirth,
      gender: values.gender,
      email: values.email,
      phone: values.phone,
      address: {
        line1: values.line1,
        line2: null,
        city: values.city,
        state: values.state,
        postalCode: values.postalCode,
        country: 'IN',
      },
    })
  }

  return (
    <Stack component="form" spacing={2} onSubmit={handleSubmit(onSubmit)} noValidate>
      <GroupLabel>Personal information</GroupLabel>
      <TextField
        label="Full name"
        required
        fullWidth
        size="small"
        disabled={disabled}
        {...register('fullName')}
        error={Boolean(errors.fullName)}
        helperText={errors.fullName?.message}
      />
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
        <FormDatePicker
          name="dateOfBirth"
          control={control}
          label="Date of birth"
          required
          disableFuture
          disabled={disabled}
          error={Boolean(errors.dateOfBirth)}
          helperText={errors.dateOfBirth?.message}
        />
        <Controller
          name="gender"
          control={control}
          render={({ field }) => (
            <FormControl fullWidth size="small" disabled={disabled}>
              <InputLabel id="member-gender-label">Gender</InputLabel>
              <Select
                labelId="member-gender-label"
                label="Gender"
                {...field}
              >
                <MenuItem value="MALE">Male</MenuItem>
                <MenuItem value="FEMALE">Female</MenuItem>
                <MenuItem value="OTHER">Other</MenuItem>
                <MenuItem value="UNDISCLOSED">Undisclosed</MenuItem>
              </Select>
            </FormControl>
          )}
        />
      </Stack>
      <GroupLabel>Contact details</GroupLabel>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
        <TextField
          label="Email"
          required
          type="email"
          fullWidth
          size="small"
          disabled={disabled}
          {...register('email')}
          error={Boolean(errors.email)}
          helperText={errors.email?.message}
        />
        <TextField
          label="Phone"
          required
          fullWidth
          size="small"
          disabled={disabled}
          {...register('phone')}
          onKeyDown={phoneFieldKeyDown}
          slotProps={{ htmlInput: { inputMode: 'tel' } }}
          error={Boolean(errors.phone)}
          helperText={errors.phone?.message}
        />
      </Stack>
      <GroupLabel>Address</GroupLabel>
      <TextField
        label="Address line"
        required
        fullWidth
        size="small"
        disabled={disabled}
        {...register('line1')}
        error={Boolean(errors.line1)}
        helperText={errors.line1?.message}
      />
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
        <TextField
          label="City"
          required
          fullWidth
          size="small"
          disabled={disabled}
          {...register('city')}
          error={Boolean(errors.city)}
          helperText={errors.city?.message}
        />
        <TextField
          label="State"
          required
          fullWidth
          size="small"
          disabled={disabled}
          {...register('state')}
          error={Boolean(errors.state)}
          helperText={errors.state?.message}
        />
        <TextField
          label="PIN code"
          required
          fullWidth
          size="small"
          disabled={disabled}
          {...register('postalCode')}
          error={Boolean(errors.postalCode)}
          helperText={errors.postalCode?.message}
        />
      </Stack>

      <Stack
        direction="row"
        spacing={1.5}
        sx={{
          justifyContent: 'flex-end',
          pt: 1,
          borderTop: '1px solid #eef1f6',
        }}
      >
        <Button
          type="submit"
          variant="contained"
          disabled={disabled || isSubmitting || updateProfileMutation.isPending}
        >
          {updateProfileMutation.isPending ? 'Saving…' : 'Save profile'}
        </Button>
      </Stack>
    </Stack>
  )
}
