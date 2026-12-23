import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Coverage } from '@ehim/contracts'
import { StaffCoverageWorkspace } from '@/features/coverage/StaffCoverageWorkspace'
import { ProviderCoverageWorkspace } from '@/features/coverage/ProviderCoverageWorkspace'
import {
  fetchDueRenewals,
  fetchMemberEligibility,
} from '@/features/coverage/api'
import { renderWithProviders, setRole, chooseMuiSelect } from './helpers'

const product = {
  id: 'prod_1', code: 'GLD', name: 'Gold Health', status: 'ACTIVE',
  coverageType: 'INPATIENT', sumInsured: 500000, deductible: 10000,
}

const member = { id: 'mem_1', fullName: 'Test Member', status: 'ACTIVE' }

const coverage = {
  id: 'cov_1',
  memberId: 'mem_1',
  productId: 'prod_1',
  productName: 'Gold Health',
  planVersionId: 'pv_1',
  planVersion: 2,
  coverageType: 'INPATIENT',
  status: 'ACTIVE',
  coverageStart: '2025-01-01',
  coverageEnd: new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10),
  members: [
    { memberRef: 'mem_1', fullName: 'Test Member', relationship: 'SELF', dateOfBirth: '1990-01-01', age: 35, premiumPaise: 400000 },
    { memberRef: 'mem_2', fullName: 'Spouse', relationship: 'SPOUSE', dateOfBirth: '1992-01-01', age: 33, premiumPaise: 100000 },
  ],
} as unknown as Coverage

const noNameCoverage = {
  ...coverage,
  id: 'cov_2',
  productName: null,
  status: 'LAPSED',
  coverageEnd: new Date(Date.now() - 5 * 86400000).toISOString().slice(0, 10),
  members: [coverage.members[0]],
} as unknown as Coverage

vi.mock('@/features/members/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/members/api')>()
  return {
    ...actual,
    searchMembers: vi.fn(async () => [member, { id: 'mem_2', fullName: 'Other Member', status: 'ACTIVE' }]),
    fetchMemberDirectory: vi.fn(async () => [member]),
  }
})
vi.mock('@/features/coverage/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/coverage/api')>()
  return {
    ...actual,
    fetchMemberEligibility: vi.fn(async () => ({
      eligible: true,
      memberId: 'mem_1',
      productId: 'prod_1',
      coverages: [coverage],
    })),
    fetchDueRenewals: vi.fn(async () => [coverage, noNameCoverage]),
  }
})
vi.mock('@/features/products/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/products/api')>()
  return { ...actual, fetchProducts: vi.fn(async () => [product]) }
})

async function pickMember(label: string | RegExp) {
  const input = await screen.findByLabelText(label)
  fireEvent.change(input, { target: { value: 'Test' } })
  // wait for debounced search + options, then pick
  const option = await screen.findByText('Test Member', {}, { timeout: 8000 })
  fireEvent.click(option)
}

describe('ProviderCoverageWorkspace', () => {
  it('verifies patient coverage and lists verification cards', async () => {
    setRole('PROVIDER_STAFF')
    renderWithProviders(<ProviderCoverageWorkspace />)
    await pickMember(/Patient or member/)
    expect(await screen.findByText(/has 1 active coverage/)).toBeTruthy()
    expect(await screen.findAllByText('Gold Health')).not.toHaveLength(0)
    expect(screen.getByText(/Renews in \d+d|Valid · \d+d left/)).toBeTruthy()
    expect(screen.getByText(/Test Member · self · age 35/)).toBeTruthy()
    // file claim navigates (MemoryRouter) — just click
    fireEvent.click(screen.getAllByRole('button', { name: 'File claim' })[0]!)
    fireEvent.click(screen.getByRole('button', { name: 'Go to claims & authorizations' }))
    // clearing the autocomplete hits the freeSolo onChange else-branch
    fireEvent.click(await screen.findByTitle('Clear'))
  })

  it('shows no-coverage result', async () => {
    setRole('PROVIDER_STAFF')
    vi.mocked(fetchMemberEligibility).mockResolvedValueOnce({
      eligible: false, memberId: 'mem_9', productId: 'p', coverages: [],
    } as never)
    renderWithProviders(<ProviderCoverageWorkspace />)
    await pickMember(/Patient or member/)
    expect(await screen.findByText(/No active coverage found/)).toBeTruthy()
  })

  it('shows eligibility error', async () => {
    setRole('PROVIDER_STAFF')
    vi.mocked(fetchMemberEligibility).mockRejectedValueOnce(new Error('lookup failed'))
    renderWithProviders(<ProviderCoverageWorkspace />)
    await pickMember(/Patient or member/)
    expect(await screen.findByText('lookup failed')).toBeTruthy()
  })
})

describe('StaffCoverageWorkspace', () => {
  it('checks member eligibility and shows verification cards + due renewals', async () => {
    setRole('UNDERWRITER')
    renderWithProviders(<StaffCoverageWorkspace />)
    await pickMember('Member')
    expect(await screen.findByText(/has 1 active coverage/)).toBeTruthy()
    // due renewals list resolves member names
    expect(await screen.findAllByText(/Test Member · v2/)).not.toHaveLength(0)
    // change renewal window
    await chooseMuiSelect('Window', '30 days')
    await waitFor(() => expect(fetchDueRenewals).toHaveBeenCalledWith(30))
    // clearing the autocomplete hits the freeSolo onChange else-branch
    fireEvent.click(await screen.findByTitle('Clear'))
  })

  it('lets claim-submitting roles file a claim from a verification card', async () => {
    setRole('PLATFORM_ADMIN')
    renderWithProviders(<StaffCoverageWorkspace />)
    await pickMember('Member')
    fireEvent.click(await screen.findByRole('button', { name: 'File claim' }))
  })

  it('filters due renewals to the searched member and shows empty state', async () => {
    setRole('PLATFORM_ADMIN')
    vi.mocked(fetchMemberEligibility).mockResolvedValue({
      eligible: false, memberId: 'mem_2', productId: 'p', coverages: [],
    } as never)
    renderWithProviders(<StaffCoverageWorkspace />)
    // pick "Other Member" (mem_2) — no due renewals for them
    const input = await screen.findByLabelText('Member')
    fireEvent.change(input, { target: { value: 'Other' } })
    fireEvent.click(await screen.findByText('Other Member', {}, { timeout: 8000 }))
    expect(await screen.findByText(/no active coverage on file/)).toBeTruthy()
    expect(await screen.findByText(/no coverages renewing/)).toBeTruthy()
  })
})
