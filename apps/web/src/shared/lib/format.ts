import type { ProductCoverageType, ProviderType } from '@ehim/contracts'

const COVERAGE_TYPE_LABELS: Record<ProductCoverageType, string> = {
  INDIVIDUAL: 'Individual',
  FAMILY_FLOATER: 'Family floater',
}

export function coverageTypeLabel(coverageType: ProductCoverageType) {
  return COVERAGE_TYPE_LABELS[coverageType]
}

const PROVIDER_TYPE_LABELS: Record<ProviderType, string> = {
  HOSPITAL: 'Hospital',
  CLINIC: 'Clinic',
  DIAGNOSTIC_CENTER: 'Diagnostic center',
  PHARMACY: 'Pharmacy',
  OTHER: 'Other',
}

export function providerTypeLabel(type: ProviderType) {
  return PROVIDER_TYPE_LABELS[type]
}

export function formatINRFromPaise(paise: number) {
  return (paise / 100).toLocaleString('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  })
}

export function formatINR(amount: number) {
  return amount.toLocaleString('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  })
}

export function formatDateIN(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-IN')
}

export function formatDateTimeIN(dateTime: string) {
  return new Date(dateTime).toLocaleString('en-IN')
}
