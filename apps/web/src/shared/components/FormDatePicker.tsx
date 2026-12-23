import { DatePicker } from '@mui/x-date-pickers/DatePicker'
import type { SxProps, Theme } from '@mui/material'
import dayjs from 'dayjs'
import { Controller, type Control, type FieldValues, type Path } from 'react-hook-form'

type FormDatePickerProps<T extends FieldValues> = {
  name: Path<T>
  control: Control<T>
  label: string
  required?: boolean
  fullWidth?: boolean
  size?: 'small' | 'medium'
  disabled?: boolean
  disableFuture?: boolean
  disablePast?: boolean
  error?: boolean
  helperText?: string
  sx?: SxProps<Theme>
}

/**
 * MUI X DatePicker bound to a react-hook-form string field (YYYY-MM-DD).
 * Keeps every date input in the app on the same picker instead of native
 * <input type="date">.
 */
export function FormDatePicker<T extends FieldValues>({
  name,
  control,
  label,
  required,
  fullWidth = true,
  size = 'small',
  disabled,
  disableFuture,
  disablePast,
  error,
  helperText,
  sx,
}: FormDatePickerProps<T>) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field }) => (
        <DatePicker
          label={label}
          value={field.value ? dayjs(field.value as string) : null}
          onChange={(date) => field.onChange(date ? date.format('YYYY-MM-DD') : '')}
          format="DD/MM/YYYY"
          disableFuture={disableFuture}
          disablePast={disablePast}
          minDate={disablePast ? dayjs() : undefined}
          maxDate={disableFuture ? dayjs() : undefined}
          slotProps={{
            textField: {
              size,
              fullWidth,
              required,
              disabled,
              error,
              helperText,
              inputRef: field.ref,
              onBlur: field.onBlur,
              sx,
            },
          }}
        />
      )}
    />
  )
}
