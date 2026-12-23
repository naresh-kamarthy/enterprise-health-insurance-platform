import {
  Box,
  Button,
  FormControl,
  IconButton,
  InputAdornment,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import PersonOutlinedIcon from '@mui/icons-material/PersonOutlined'
import EmailOutlinedIcon from '@mui/icons-material/EmailOutlined'
import LockOutlinedIcon from '@mui/icons-material/LockOutlined'
import PhoneOutlinedIcon from '@mui/icons-material/PhoneOutlined'
import HomeOutlinedIcon from '@mui/icons-material/HomeOutlined'
import LocationCityOutlinedIcon from '@mui/icons-material/LocationCityOutlined'
import PublicOutlinedIcon from '@mui/icons-material/PublicOutlined'
import MapOutlinedIcon from '@mui/icons-material/MapOutlined'
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined'
import CloseOutlinedIcon from '@mui/icons-material/CloseOutlined'
import VerifiedUserOutlinedIcon from '@mui/icons-material/VerifiedUserOutlined'
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined'
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined'
import ShieldOutlinedIcon from '@mui/icons-material/ShieldOutlined'
import MarkEmailReadOutlinedIcon from '@mui/icons-material/MarkEmailReadOutlined'
import CheckCircleOutlineOutlinedIcon from '@mui/icons-material/CheckCircleOutlineOutlined'
import { Controller, type Control, type FieldErrors, type UseFormRegister } from 'react-hook-form'
import { useRef, useState } from 'react'
import type { SvgIconComponent } from '@mui/icons-material'
import { FormDatePicker } from '@/shared/components/FormDatePicker'
import { phoneFieldKeyDown } from '@/shared/components/formUtils'
import { FieldLabel } from './RegisterStepper'
import {
  ACCEPTED_DOCUMENT_TYPES,
  inputSlotSx,
  type RegisterFormValues,
} from './registerForm'

function startIcon(Icon: SvgIconComponent, size = 20) {
  return (
    <InputAdornment position="start">
      <Icon sx={{ color: '#64748b', fontSize: size }} />
    </InputAdornment>
  )
}

function PasswordAdornment({
  visible,
  onToggle,
  label,
}: {
  visible: boolean
  onToggle: () => void
  label: string
}) {
  return (
    <InputAdornment position="end">
      <IconButton onClick={onToggle} edge="end" size="small" aria-label={label}>
        {visible ? (
          <VisibilityOffOutlinedIcon sx={{ fontSize: 18, color: '#64748b' }} />
        ) : (
          <VisibilityOutlinedIcon sx={{ fontSize: 18, color: '#64748b' }} />
        )}
      </IconButton>
    </InputAdornment>
  )
}

type StepProps = {
  registerField: UseFormRegister<RegisterFormValues>
  control: Control<RegisterFormValues>
  errors: FieldErrors<RegisterFormValues>
}

export function AccountStep({ registerField, errors }: StepProps) {
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  return (
    <Stack spacing={2}>
      <TextField
        size="small"
        label="Email Address"
        type="email"
        autoComplete="email"
        placeholder="name@gmail.com"
        fullWidth
        required
        {...registerField('email')}
        error={Boolean(errors.email)}
        helperText={errors.email?.message}
        slotProps={{ input: { startAdornment: startIcon(EmailOutlinedIcon) } }}
        sx={inputSlotSx}
      />
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
        <TextField
          size="small"
          label="Password"
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          placeholder="Minimum 8 characters"
          fullWidth
          required
          {...registerField('password')}
          error={Boolean(errors.password)}
          helperText={errors.password?.message}
          slotProps={{
            input: {
              startAdornment: startIcon(LockOutlinedIcon),
              endAdornment: (
                <PasswordAdornment
                  visible={showPassword}
                  onToggle={() => setShowPassword(!showPassword)}
                  label="toggle password visibility"
                />
              ),
            },
          }}
          sx={inputSlotSx}
        />
        <TextField
          size="small"
          label="Confirm Password"
          type={showConfirmPassword ? 'text' : 'password'}
          autoComplete="new-password"
          placeholder="Re-enter password"
          fullWidth
          required
          {...registerField('confirmPassword')}
          error={Boolean(errors.confirmPassword)}
          helperText={errors.confirmPassword?.message}
          slotProps={{
            input: {
              startAdornment: startIcon(LockOutlinedIcon),
              endAdornment: (
                <PasswordAdornment
                  visible={showConfirmPassword}
                  onToggle={() => setShowConfirmPassword(!showConfirmPassword)}
                  label="toggle confirm password visibility"
                />
              ),
            },
          }}
          sx={inputSlotSx}
        />
      </Stack>
    </Stack>
  )
}

export function PersonalStep({ registerField, control, errors }: StepProps) {
  return (
    <Stack spacing={2}>
      <TextField
        size="small"
        label="Full Name"
        autoComplete="name"
        placeholder="e.g. Naresh Kamarthy"
        fullWidth
        required
        {...registerField('displayName')}
        error={Boolean(errors.displayName)}
        helperText={errors.displayName?.message}
        slotProps={{ input: { startAdornment: startIcon(PersonOutlinedIcon) } }}
        sx={inputSlotSx}
      />
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
        <FormDatePicker
          name="dateOfBirth"
          control={control}
          label="Date of Birth"
          required
          disableFuture
          error={Boolean(errors.dateOfBirth)}
          helperText={errors.dateOfBirth?.message}
          sx={inputSlotSx}
        />
        <Controller
          name="gender"
          control={control}
          render={({ field }) => (
            <FormControl fullWidth size="small" sx={inputSlotSx}>
              <InputLabel id="register-gender-label">Gender</InputLabel>
              <Select labelId="register-gender-label" label="Gender" {...field}>
                <MenuItem value="MALE">Male</MenuItem>
                <MenuItem value="FEMALE">Female</MenuItem>
                <MenuItem value="OTHER">Other</MenuItem>
                <MenuItem value="UNDISCLOSED">Undisclosed</MenuItem>
              </Select>
            </FormControl>
          )}
        />
      </Stack>
      <TextField
        size="small"
        label="Phone Number"
        type="tel"
        autoComplete="tel"
        placeholder="+91 98765 43210"
        fullWidth
        required
        {...registerField('phone')}
        onKeyDown={phoneFieldKeyDown}
        slotProps={{
          htmlInput: { inputMode: 'tel' },
          input: { startAdornment: startIcon(PhoneOutlinedIcon) },
        }}
        error={Boolean(errors.phone)}
        helperText={errors.phone?.message}
        sx={inputSlotSx}
      />
    </Stack>
  )
}

export function AddressStep({ registerField, errors }: StepProps) {
  return (
    <Stack spacing={2}>
      <TextField
        size="small"
        label="Address Line"
        autoComplete="address-line1"
        placeholder="House no, street, area"
        fullWidth
        required
        {...registerField('line1')}
        error={Boolean(errors.line1)}
        helperText={errors.line1?.message}
        slotProps={{ input: { startAdornment: startIcon(HomeOutlinedIcon) } }}
        sx={inputSlotSx}
      />
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
        <TextField
          size="small"
          label="City"
          autoComplete="address-level2"
          fullWidth
          required
          {...registerField('city')}
          error={Boolean(errors.city)}
          helperText={errors.city?.message}
          slotProps={{ input: { startAdornment: startIcon(LocationCityOutlinedIcon) } }}
          sx={inputSlotSx}
        />
        <TextField
          size="small"
          label="State"
          autoComplete="address-level1"
          fullWidth
          required
          {...registerField('state')}
          error={Boolean(errors.state)}
          helperText={errors.state?.message}
          slotProps={{ input: { startAdornment: startIcon(PublicOutlinedIcon) } }}
          sx={inputSlotSx}
        />
        <TextField
          size="small"
          label="PIN Code"
          autoComplete="postal-code"
          inputMode="numeric"
          fullWidth
          required
          {...registerField('postalCode')}
          error={Boolean(errors.postalCode)}
          helperText={errors.postalCode?.message}
          slotProps={{ input: { startAdornment: startIcon(MapOutlinedIcon) } }}
          sx={inputSlotSx}
        />
      </Stack>
    </Stack>
  )
}

export function IdentityStep({
  control,
  errors,
  selectedDocument,
  watchedName,
  watchedEmail,
  watchedPhone,
}: StepProps & {
  selectedDocument: File | null
  watchedName: string
  watchedEmail: string
  watchedPhone: string
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  return (
    <Stack spacing={2.5}>
      {/* Registration summary */}
      <Box
        sx={{
          p: 1.75,
          borderRadius: '14px',
          bgcolor: '#f8fafc',
          border: '1px solid #e2e8f0',
        }}
      >
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1 }}>
          <PersonOutlinedIcon sx={{ fontSize: 16, color: '#2f4ecb' }} />
          <Typography variant="body2" sx={{ fontWeight: 700, color: '#0f172a' }}>
            {watchedName?.trim() || 'Your name'}
          </Typography>
        </Stack>
        <Stack spacing={0.5}>
          <Typography variant="caption" color="text.secondary">
            {watchedEmail || '—'}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {watchedPhone || '—'}
          </Typography>
        </Stack>
      </Box>

      {/* What happens next */}
      <Stack spacing={1.25}>
        {[
          { icon: MarkEmailReadOutlinedIcon, text: 'Verify your email with a one-time code' },
          { icon: ShieldOutlinedIcon, text: 'Our team reviews your identity document' },
          { icon: CheckCircleOutlineOutlinedIcon, text: 'Account activates once approved' },
        ].map(({ icon: Icon, text }) => (
          <Stack key={text} direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
            <Box
              sx={{
                width: 28,
                height: 28,
                borderRadius: '8px',
                bgcolor: '#eff6ff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Icon sx={{ fontSize: 16, color: '#2f4ecb' }} />
            </Box>
            <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.85rem' }}>
              {text}
            </Typography>
          </Stack>
        ))}
      </Stack>

      {/* Document upload */}
      <Controller
        name="document"
        control={control}
        render={({ field }) => (
          <Box>
            <FieldLabel>Identity document</FieldLabel>
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_DOCUMENT_TYPES.join(',')}
              hidden
              onChange={(event) => field.onChange(event.target.files?.[0] ?? null)}
            />
            {selectedDocument ? (
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1.5,
                  p: 1.5,
                  borderRadius: '14px',
                  border: '1px solid #bbf7d0',
                  bgcolor: '#f0fdf4',
                }}
              >
                <VerifiedUserOutlinedIcon sx={{ color: '#16a34a', fontSize: 22 }} />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="body2" noWrap sx={{ fontWeight: 600 }}>
                    {selectedDocument.name}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {(selectedDocument.size / 1024).toFixed(0)} KB · ready to upload
                  </Typography>
                </Box>
                <IconButton
                  size="small"
                  aria-label="Remove document"
                  onClick={() => {
                    field.onChange(null)
                    /* v8 ignore next -- the hidden input stays mounted while this button renders */
                    if (fileInputRef.current) fileInputRef.current.value = ''
                  }}
                >
                  <CloseOutlinedIcon sx={{ fontSize: 18 }} />
                </IconButton>
              </Box>
            ) : (
              <Button
                type="button"
                variant="outlined"
                fullWidth
                onClick={() => fileInputRef.current?.click()}
                startIcon={<UploadFileOutlinedIcon />}
                sx={{
                  justifyContent: 'flex-start',
                  textTransform: 'none',
                  borderRadius: '14px',
                  borderStyle: 'dashed',
                  borderColor: '#cbd5e1',
                  borderWidth: 1.5,
                  color: '#475569',
                  py: 2,
                  '&:hover': { borderColor: '#2f4ecb', bgcolor: '#eff6ff', borderStyle: 'dashed' },
                }}
              >
                Upload Aadhaar / PAN or other identity proof
              </Button>
            )}
            {errors.document ? (
              <Typography variant="caption" color="error" sx={{ display: 'block', mt: 0.75, ml: 0.5 }}>
                {errors.document.message}
              </Typography>
            ) : (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75, ml: 0.5 }}>
                PDF, JPEG or PNG · max 5 MB · used for verification only
              </Typography>
            )}
          </Box>
        )}
      />
    </Stack>
  )
}
