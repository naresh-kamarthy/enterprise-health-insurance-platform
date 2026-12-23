import type {
  BenefitRules,
  EligibilityRules,
  PlanVersionStatus,
  PremiumRules,
} from '@ehim/contracts'

export type PlanVersionRecord = {
  id: string
  productId: string
  version: number
  status: PlanVersionStatus
  effectiveFrom: string
  effectiveTo: string | null
  benefitRules: BenefitRules
  eligibilityRules: EligibilityRules
  premiumRules: PremiumRules
  createdAt: Date
  updatedAt: Date
}

export type CreatePlanVersionInput = {
  productId: string
  effectiveFrom: string
  effectiveTo: string | null
  benefitRules: BenefitRules
  eligibilityRules: EligibilityRules
  premiumRules: PremiumRules
}

export type UpdatePlanVersionInput = {
  effectiveFrom?: string | undefined
  effectiveTo?: string | null | undefined
  benefitRules?: BenefitRules | undefined
  eligibilityRules?: EligibilityRules | undefined
  premiumRules?: PremiumRules | undefined
}

export type PlanVersionListFilter = {
  statuses?: PlanVersionStatus[] | undefined
}
