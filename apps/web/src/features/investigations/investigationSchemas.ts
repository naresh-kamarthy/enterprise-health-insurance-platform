import {
  investigationOutcomeSchema,
  investigationRecommendationSchema,
} from '@ehim/contracts'
import { z } from 'zod'

export const findingFormSchema = z.object({
  note: z
    .string()
    .trim()
    .min(3, 'Finding notes must be at least 3 characters')
    .max(1000, 'Finding note is too long'),
  signalId: z.string().trim().max(100, 'Signal ID is too long'),
})

export const recommendationFormSchema = z.object({
  recommendation: investigationRecommendationSchema,
  note: z.string().trim().max(500, 'Note must be 500 characters or fewer'),
})

export const closeFormSchema = z.object({
  outcome: investigationOutcomeSchema,
  note: z.string().trim().max(500, 'Note must be 500 characters or fewer'),
})
