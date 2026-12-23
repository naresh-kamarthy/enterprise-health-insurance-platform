import { memberGenderSchema } from '@ehim/contracts'
import { z } from 'zod'
import { isFutureDate, isValidDate } from '@/shared/components/formUtils'

export const ACCEPTED_DOCUMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png']
const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024

export const registerSchema = z
  .object({
    displayName: z.string().trim().min(1, 'Full name is required').max(100, 'Full name is too long'),
    email: z.email('Enter a valid email address'),
    password: z.string().min(8, 'Password must be at least 8 characters').max(128, 'Password is too long'),
    confirmPassword: z.string().min(1, 'Please confirm your password'),
    dateOfBirth: z
      .string()
      .min(1, 'Date of birth is required')
      .refine(isValidDate, 'Enter a valid date')
      .refine((value) => !isFutureDate(value), 'Date of birth cannot be in the future'),
    gender: memberGenderSchema,
    phone: z
      .string()
      .trim()
      .min(1, 'Phone number is required')
      .max(20, 'Phone number must be 20 characters or fewer')
      .regex(/^\+?[0-9]+$/, 'Phone number may only contain digits (optional leading +)'),
    line1: z.string().trim().min(1, 'Address line is required').max(200, 'Address line is too long'),
    city: z.string().trim().min(1, 'City is required').max(100, 'City is too long'),
    state: z.string().trim().min(1, 'State is required').max(100, 'State is too long'),
    postalCode: z
      .string()
      .trim()
      .min(3, 'PIN code must be at least 3 characters')
      .max(10, 'PIN code is too long'),
    document: z
      .instanceof(File, { error: 'Please select an identity document' })
      .refine((file) => ACCEPTED_DOCUMENT_TYPES.includes(file.type), 'Only PDF, JPEG, and PNG files are accepted')
      .refine((file) => file.size <= MAX_DOCUMENT_BYTES, 'File exceeds the 5 MB upload limit'),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  })

export type RegisterFormValues = z.infer<typeof registerSchema>
type RegisterField = keyof RegisterFormValues

export const inputSlotSx = { '& .MuiInputBase-root': { borderRadius: '14px' } }

export const STEPS: { title: string; description: string; fields: RegisterField[] }[] = [
  {
    title: 'Account',
    description: 'Choose the email and password you will use to sign in.',
    fields: ['email', 'password', 'confirmPassword'],
  },
  {
    title: 'Personal details',
    description: 'Tell us who you are so we can create your member profile.',
    fields: ['displayName', 'dateOfBirth', 'gender', 'phone'],
  },
  {
    title: 'Address',
    description: 'Your residential address for policy correspondence.',
    fields: ['line1', 'city', 'state', 'postalCode'],
  },
  {
    title: 'Identity proof',
    description: 'Upload a document so our team can verify and approve your account.',
    fields: ['document'],
  },
]
