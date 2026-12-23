import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CoveragePicker } from '@/shared/components/CoveragePicker'
import {
  fetchMyCoverages,
  fetchMemberEligibility,
} from '@/features/coverage/api'
import {
  fetchMemberDirectory,
  searchMembers,
} from '@/features/members/api'
import { getMyAgent } from '@/features/agents/api'
import { fetchProducts } from '@/features/products/api'
import {
  fetchCoverageClaimSummary,
  fetchMyClaims,
  fetchMyPriorAuthorizations,
} from '@/features/claims/api'
import { renderWithProviders, setRole, chooseMuiSelect } from './helpers'

vi.mock('@/features/coverage/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/coverage/api')>()
  return { ...actual, fetchMyCoverages: vi.fn(), fetchMemberEligibility: vi.fn() }
})
vi.mock('@/features/members/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/members/api')>()
  return { ...actual, fetchMemberDirectory: vi.fn(async () => []), searchMembers: vi.fn(async () => []) }
})
vi.mock('@/features/agents/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/agents/api')>()
  return { ...actual, getMyAgent: vi.fn() }
})
vi.mock('@/features/products/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/products/api')>()
  return { ...actual, fetchProducts: vi.fn(async () => []) }
})
vi.mock('@/features/claims/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/claims/api')>()
  return {
    ...actual,
    fetchCoverageClaimSummary: vi.fn(),
    fetchMyClaims: vi.fn(async () => []),
    fetchMyPriorAuthorizations: vi.fn(async () => []),
  }
})

const cov = (over: Record<string, unknown> = {}) => ({
  id: 'cov_1',
  memberId: 'mem_1',
  productId: 'prod_1',
  productName: 'Gold Health',
  planVersion: 2,
  coverageType: 'INDIVIDUAL',
  status: 'ACTIVE',
  coverageStart: '2025-01-01',
  coverageEnd: '2026-01-01',
  ...over,
})

const summary = {
  coverageId: 'cov_1',
  productId: 'prod_1',
  planVersionId: 'pv_1',
  planVersion: 2,
  coverageType: 'INDIVIDUAL',
  status: 'ACTIVE',
  coverageStart: '2025-01-01',
  coverageEnd: '2026-01-01',
  sumInsuredPaise: 50000000,
  settledPaise: 10000000,
  remainingSumInsuredPaise: 40000000,
  deductiblePaise: 500000,
  copayPercent: 10,
  waitingPeriodDays: 30,
  claimsEligibleFrom: '2025-06-01',
  members: [],
}

const member = { id: 'mem_1', fullName: 'Client One', status: 'ACTIVE' }

describe('CoveragePicker — policyholder self view', () => {
  it('lists only active coverages and reports terms with estimate', async () => {
    setRole('POLICYHOLDER')
    vi.mocked(fetchMyCoverages).mockResolvedValue([
      cov() as never,
      cov({ id: 'cov_lapsed', status: 'LAPSED' }) as never,
    ])
    vi.mocked(fetchProducts).mockResolvedValue([
      { id: 'prod_1', name: 'Gold Health', code: 'GH' },
    ] as never)
    vi.mocked(fetchCoverageClaimSummary).mockResolvedValue(summary as never)
    const onChange = vi.fn()
    renderWithProviders(<CoveragePicker coverageId="cov_1" onChange={onChange} estimatePaise={60000000} />)

    expect(await screen.findByText(/Sum insured/)).toBeTruthy()
    expect(screen.getByText(/exceeds remaining sum insured/)).toBeTruthy()
    // only the ACTIVE coverage is selectable — open the menu and count options
    const select = await screen.findByRole('combobox', { name: 'Coverage' })
    fireEvent.mouseDown(select)
    await screen.findByRole('option', { name: /Gold Health · v2/ })
    expect(screen.getAllByRole('option')).toHaveLength(1)
  })

  it('shows plan-terms-unavailable alert and product fallback name', async () => {
    setRole('POLICYHOLDER')
    vi.mocked(fetchMyCoverages).mockResolvedValue([
      cov({ productName: null }) as never,
    ])
    vi.mocked(fetchProducts).mockResolvedValue([
      { id: 'prod_1', name: 'Gold Health', code: 'GH' },
    ] as never)
    vi.mocked(fetchCoverageClaimSummary).mockResolvedValue({
      ...summary,
      sumInsuredPaise: null,
      remainingSumInsuredPaise: null,
      waitingPeriodDays: 0,
      claimsEligibleFrom: null,
    } as never)
    renderWithProviders(<CoveragePicker coverageId="cov_1" onChange={() => {}} />)
    expect(await screen.findByText('Plan terms unavailable for this coverage')).toBeTruthy()
    expect(await screen.findByText(/Gold Health \(GH\)/)).toBeTruthy()
  })
})

describe('CoveragePicker — staff view', () => {
  it('searches members, lists coverages and selects one', async () => {
    setRole('PLATFORM_ADMIN')
    vi.mocked(searchMembers).mockResolvedValue([member] as never)
    vi.mocked(fetchMemberEligibility).mockResolvedValue({
      eligible: true,
      memberId: 'mem_1',
      productId: 'prod_1',
      coverages: [cov() as never],
    } as never)
    vi.mocked(fetchCoverageClaimSummary).mockResolvedValue(summary as never)
    const onChange = vi.fn()
    renderWithProviders(<CoveragePicker coverageId="" onChange={onChange} />)

    const input = await screen.findByLabelText('Member / patient')
    fireEvent.change(input, { target: { value: 'Client' } })
    // wait for debounced search + autocomplete option
    const option = await screen.findByText(/Client One · mem_1/, {}, { timeout: 8000 })
    fireEvent.click(option)

    expect(await screen.findByText(/Loading coverages|Gold Health/)).toBeTruthy()
    await chooseMuiSelect('Coverage', /Gold Health · v2/)
    await waitFor(() => expect(onChange).toHaveBeenCalledWith('cov_1'))
    expect(fetchMemberEligibility).toHaveBeenCalledWith('mem_1')
  })

  it('shows no-active-coverages warning', async () => {
    setRole('PLATFORM_ADMIN')
    vi.mocked(searchMembers).mockResolvedValue([member] as never)
    vi.mocked(fetchMemberEligibility).mockResolvedValue({
      eligible: false,
      memberId: 'mem_1',
      productId: 'p',
      coverages: [],
    } as never)
    renderWithProviders(<CoveragePicker coverageId="" onChange={() => {}} />)
    const input = await screen.findByLabelText('Member / patient')
    fireEvent.change(input, { target: { value: 'Client' } })
    const option = await screen.findByText(/Client One · mem_1/, {}, { timeout: 8000 })
    fireEvent.click(option)
    expect(await screen.findByText('No active coverages found for this member.')).toBeTruthy()
  })

  it('shows direct coverage-id field when no member chosen', async () => {
    setRole('PLATFORM_ADMIN')
    const onChange = vi.fn()
    renderWithProviders(<CoveragePicker coverageId="" onChange={onChange} label="Pick coverage" />)
    const field = await screen.findByLabelText(/Pick coverage/)
    fireEvent.change(field, { target: { value: 'cov_direct' } })
    expect(onChange).toHaveBeenCalledWith('cov_direct')
  })
})

describe('CoveragePicker — agent view', () => {
  it('lists only assigned book members', async () => {
    setRole('AGENT')
    vi.mocked(getMyAgent).mockResolvedValue({
      id: 'ag_1', assignedMemberIds: ['mem_1'], status: 'ACTIVE',
    } as never)
    vi.mocked(fetchMemberDirectory).mockResolvedValue([member] as never)
    vi.mocked(fetchMemberEligibility).mockResolvedValue({
      eligible: true,
      memberId: 'mem_1',
      productId: 'prod_1',
      coverages: [cov() as never],
    } as never)
    renderWithProviders(<CoveragePicker coverageId="" onChange={() => {}} />)

    const input = await screen.findByLabelText('Client')
    expect(await screen.findByText('Only members assigned to you are listed')).toBeTruthy()
    fireEvent.mouseDown(input)
    fireEvent.click((await screen.findAllByText('Client One', {}, { timeout: 8000 })).at(-1)!)
    await chooseMuiSelect('Coverage', /Gold Health · v2/)
  })

  it('shows empty-book helper when agent has no members', async () => {
    setRole('AGENT')
    vi.mocked(getMyAgent).mockResolvedValue({
      id: 'ag_1', assignedMemberIds: [], status: 'ACTIVE',
    } as never)
    renderWithProviders(<CoveragePicker coverageId="" onChange={() => {}} />)
    expect(await screen.findByText('Loading your book of business…')).toBeTruthy()
  })
})

describe('CoveragePicker — provider staff view', () => {
  it('builds patient options from claims and prior authorizations', async () => {
    setRole('PROVIDER_STAFF')
    vi.mocked(fetchMyClaims).mockResolvedValue([
      { id: 'cl_1', memberId: 'mem_1' },
      { id: 'cl_2', memberId: 'mem_2' },
    ] as never)
    vi.mocked(fetchMyPriorAuthorizations).mockResolvedValue([
      { id: 'pa_1', memberId: 'mem_1' },
    ] as never)
    vi.mocked(fetchMemberDirectory).mockResolvedValue([
      member,
      { id: 'mem_2', fullName: 'Client Two', status: 'ACTIVE' },
    ] as never)
    vi.mocked(fetchMemberEligibility).mockResolvedValue({
      eligible: true,
      memberId: 'mem_2',
      productId: 'prod_1',
      coverages: [cov({ id: 'cov_2', productName: 'Silver Health' }) as never],
    } as never)
    renderWithProviders(<CoveragePicker coverageId="" onChange={() => {}} />)

    const input = await screen.findByLabelText('Member / patient')
    fireEvent.mouseDown(input)
    const option = await screen.findAllByText(/Client Two · mem_2/, {}, { timeout: 8000 })
    fireEvent.click(option.at(-1)!)
    await chooseMuiSelect('Coverage', /Silver Health · v2/)
  })
})
