import { Chip, Stack } from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import type { Coverage, HealthPlanProduct } from '@ehim/contracts'
import { fetchProducts } from '../products/api'

export function useProductLookup() {
  const productsQuery = useQuery({
    queryKey: ['products', 'all'],
    queryFn: () => fetchProducts('ALL'),
  })
  const productById = new Map((productsQuery.data ?? []).map((product) => [product.id, product]))
  return (productId: string) => productById.get(productId)
}

export function productLabel(product: HealthPlanProduct | undefined, fallbackId: string): string {
  return product ? `${product.name} (${product.code})` : fallbackId
}

export function coverageProductLabel(
  coverage: Coverage,
  lookup: (productId: string) => HealthPlanProduct | undefined,
): string {
  if (coverage.productName) return coverage.productName
  return productLabel(lookup(coverage.productId), coverage.productId)
}

export function CoverageMembers({ coverage }: { coverage: Coverage }) {
  return (
    <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: 'wrap', mt: 1.25 }}>
      {coverage.members.map((member) => (
        <Chip
          key={member.memberRef}
          size="small"
          variant="outlined"
          label={`${member.fullName} · ${member.relationship.toLowerCase()} · age ${member.age}`}
          sx={{
            fontWeight: 600,
            fontSize: '0.72rem',
            color: '#475467',
            borderColor: '#e4e7ec',
            bgcolor: '#f8fafc',
            height: 26,
          }}
        />
      ))}
    </Stack>
  )
}

export const RENEWAL_WINDOW_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000

export function isWithinRenewalWindow(coverageEnd: string) {
  const endUtc = new Date(`${coverageEnd}T00:00:00.000Z`).getTime()
  const now = Date.now()
  return (
    now >= endUtc - RENEWAL_WINDOW_DAYS * DAY_MS &&
    now <= endUtc + RENEWAL_WINDOW_DAYS * DAY_MS
  )
}
