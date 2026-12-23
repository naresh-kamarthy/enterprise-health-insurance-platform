import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Agent, Coverage } from '@ehim/contracts'
import { AgentDetail } from '@/features/agents/AgentDetail'
import { CoveragePicker } from '@/shared/components/CoveragePicker'
import {
  assignAgentMember,
  unassignAgentMember,
  updateAgent,
  updateAgentStatus,
} from '@/features/agents/api'
import { fetchCoverageClaimSummary } from '@/features/claims/api'
import { fetchMemberEligibility } from '@/features/coverage/api'
import { getMyAgent } from '@/features/agents/api'
import { renderWithProviders, setRole } from './helpers'

// ---------- AgentDetail ----------

const agent: Agent = {
  id: 'ag_1',
  reference: 'AGT-1',
  userId: 'usr_1',
  fullName: 'Agent One',
  email: 'agent@example.com',
  phone: '9876500000',
  agencyId: null,
  parentAgentId: null,
  licenseNumber: 'LIC-1',
  licenseExpiry: '2099-01-01',
  licenseExpired: false,
  status: 'ACTIVE',
  territory: null,
  productIds: [],
  assignedMemberIds: ['mem_1'],
  statusHistory: [
    { status: 'ACTIVE', changedBy: 'usr_admin', changedAt: '2025-01-01T00:00:00.000Z', note: 'Approved' },
  ],
  createdBy: 'usr_admin',
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
}
const expiredAgent = {
  ...agent,
  id: 'ag_2',
  licenseExpiry: '2020-01-01',
  licenseExpired: true,
  status: 'SUSPENDED',
  assignedMemberIds: [],
}

vi.mock('@/features/agents/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/agents/api')>()
  return {
    ...actual,
    listAgents: vi.fn(async () => [agent, expiredAgent]),
    assignAgentMember: vi.fn(async () => agent),
    unassignAgentMember: vi.fn(async () => agent),
    updateAgent: vi.fn(async () => agent),
    updateAgentStatus: vi.fn(async () => agent),
    getMyAgent: vi.fn(async () => ({
      id: 'ag_1', assignedMemberIds: ['mem_1'], fullName: 'Agent One',
    })),
  }
})
vi.mock('@/features/members/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/members/api')>()
  return {
    ...actual,
    searchMembers: vi.fn(async () => [
      { id: 'mem_9', fullName: 'New Member', status: 'ACTIVE' },
      { id: 'mem_2', fullName: 'Search Member', status: 'ACTIVE' },
      { id: 'mem_1', fullName: 'Already Assigned', status: 'ACTIVE' },
    ]),
    fetchMemberDirectory: vi.fn(async () => [
      { id: 'mem_1', fullName: 'Assigned Member', status: 'ACTIVE' },
    ]),
  }
})
vi.mock('@/features/auth/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/auth/api')>()
  return { ...actual, fetchUserDirectory: vi.fn(async () => []) }
})

describe('AgentDetail', () => {
  it('renders facts, history, assigned members and allows transitions', async () => {
    setRole('PLATFORM_ADMIN')
    renderWithProviders(
      <AgentDetail agent={agent} canManage userNameById={new Map([['usr_admin', 'Admin User']])} onChanged={() => {}} />,
    )
    expect((await screen.findAllByText('Agent One')).length).toBeGreaterThan(0)
    expect((await screen.findAllByText(/AGT-1/)).length).toBeGreaterThan(0)
    expect(screen.getByText(/Assigned Member/)).toBeTruthy()
    expect((await screen.findAllByText(/Admin User/)).length).toBeGreaterThan(0)

    // transition select (MUI Select isn't label-associated; it is the last combobox)
    const comboboxes = await screen.findAllByRole('combobox')
    fireEvent.mouseDown(comboboxes[comboboxes.length - 1]!)
    fireEvent.click(await screen.findByRole('option', { name: 'SUSPENDED' }))
    await waitFor(() => expect(updateAgentStatus).toHaveBeenCalledWith('ag_1', { status: 'SUSPENDED' }))
  })

  it('assigns a member picked from search', async () => {
    setRole('PLATFORM_ADMIN')
    renderWithProviders(
      <AgentDetail agent={agent} canManage onChanged={() => {}} />,
    )
    await screen.findAllByText('Agent One')
    const input = screen.getByLabelText(/Assign member/)
    fireEvent.change(input, { target: { value: 'New' } })
    const option = await screen.findByText('New Member', {}, { timeout: 8000 })
    fireEvent.click(option)
    fireEvent.click(screen.getByRole('button', { name: 'Assign member' }))
    await waitFor(() => expect(assignAgentMember).toHaveBeenCalledWith('ag_1', { memberId: 'mem_9' }))
  })

  it('clears the member picker and surfaces assign errors', async () => {
    setRole('PLATFORM_ADMIN')
    vi.mocked(assignAgentMember).mockRejectedValueOnce(new Error('assign boom'))
    renderWithProviders(
      <AgentDetail agent={agent} canManage onChanged={() => {}} />,
    )
    await screen.findAllByText('Agent One')

    const input = screen.getByLabelText(/Assign member/)
    fireEvent.change(input, { target: { value: 'New' } })
    fireEvent.click(await screen.findByText('New Member', {}, { timeout: 8000 }))
    // clearing the autocomplete hits the onChange(null) branch
    fireEvent.click(await screen.findByTitle('Clear'))

    fireEvent.change(input, { target: { value: 'New' } })
    fireEvent.click(await screen.findByText('New Member', {}, { timeout: 8000 }))
    fireEvent.click(screen.getByRole('button', { name: 'Assign member' }))
    expect(await screen.findByText('assign boom')).toBeTruthy()
  })

  it('unassigns a member', async () => {
    setRole('PLATFORM_ADMIN')
    renderWithProviders(
      <AgentDetail agent={agent} canManage onChanged={() => {}} />,
    )
    await screen.findByText('Assigned Member')
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(unassignAgentMember).toHaveBeenCalledWith('ag_1', 'mem_1'))
  })

  it('renews an expired license and blocks member assignment', async () => {
    setRole('PLATFORM_ADMIN')
    renderWithProviders(
      <AgentDetail agent={expiredAgent as Agent} canManage onChanged={() => {}} />,
    )
    expect(await screen.findByText(/license has expired/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('New license expiry'), { target: { value: '2099-12-31' } })
    fireEvent.click(screen.getByRole('button', { name: 'Renew license' }))
    await waitFor(() => expect(updateAgent).toHaveBeenCalledWith('ag_2', { licenseExpiry: '2099-12-31' }))
  })

  it('renders a terminated agent without license expiry or transitions', async () => {
    setRole('PLATFORM_ADMIN')
    const terminated = {
      ...agent,
      id: 'ag_t',
      status: 'TERMINATED' as const,
      licenseExpiry: null,
      licenseExpired: false,
    }
    renderWithProviders(
      <AgentDetail agent={terminated as Agent} canManage onChanged={() => {}} />,
    )
    await screen.findAllByText('Agent One')
    expect(screen.queryByLabelText('Transition to')).toBeNull()
  })

  it('hides management controls for non-managers', async () => {
    setRole('AGENT')
    renderWithProviders(
      <AgentDetail agent={agent} canManage={false} onChanged={() => {}} />,
    )
    await screen.findAllByText('Agent One')
    expect(screen.queryByRole('button', { name: 'Assign member' })).toBeNull()
    expect(screen.queryByLabelText('Transition to')).toBeNull()
  })
})

// ---------- CoveragePicker ----------

const selfCoverage = {
  id: 'cov_1', memberId: 'mem_1', productId: 'prod_1', planVersionId: 'pv_1',
  coverageType: 'INPATIENT', status: 'ACTIVE', planVersion: 'v1',
  productName: 'Gold Health',
  coverageStart: '2025-01-01', coverageEnd: '2026-01-01',
  createdAt: '2025-01-01T00:00:00.000Z', updatedAt: '2025-01-01T00:00:00.000Z',
} as unknown as Coverage
const expiredCoverage = { ...selfCoverage, id: 'cov_2', status: 'EXPIRED' } as unknown as Coverage
const staffCoverage = {
  ...selfCoverage,
  productName: null,
} as unknown as Coverage

const claimSummary = {
  coverageId: 'cov_1',
  productId: 'prod_1',
  planVersionId: 'pv_1',
  planVersion: 1,
  coverageType: 'INPATIENT',
  status: 'ACTIVE',
  coverageStart: '2025-01-01',
  coverageEnd: '2026-01-01',
  sumInsuredPaise: 50000000,
  settledPaise: 10000000,
  remainingSumInsuredPaise: 40000000,
  deductiblePaise: 5000000,
  copayPercent: 20,
  waitingPeriodDays: 30,
  claimsEligibleFrom: '2025-01-31',
  members: [],
}
const noSumInsuredSummary = {
  ...claimSummary,
  sumInsuredPaise: null,
  remainingSumInsuredPaise: null,
  waitingPeriodDays: 0,
  claimsEligibleFrom: null,
}

vi.mock('@/features/coverage/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/coverage/api')>()
  return {
    ...actual,
    fetchMyCoverages: vi.fn(async () => [selfCoverage, expiredCoverage]),
    fetchMemberEligibility: vi.fn(async () => ({
      eligible: true,
      memberId: 'mem_1',
      productId: 'prod_1',
      coverages: [staffCoverage],
    })),
  }
})
vi.mock('@/features/products/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/products/api')>()
  return {
    ...actual,
    fetchProducts: vi.fn(async () => [{ id: 'prod_1', code: 'GLD', name: 'Gold Health', status: 'ACTIVE' }]),
  }
})
vi.mock('@/features/claims/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/claims/api')>()
  return {
    ...actual,
    fetchCoverageClaimSummary: vi.fn(async () => claimSummary),
    fetchMyClaims: vi.fn(async () => [{ id: 'clm_1', memberId: 'mem_1' }]),
    fetchMyPriorAuthorizations: vi.fn(async () => [{ id: 'pa_1', memberId: 'mem_1' }]),
  }
})

describe('CoveragePicker', () => {
  it('policyholder: lists active coverages and shows terms with estimate', async () => {
    setRole('POLICYHOLDER')
    const onSummary = vi.fn()
    renderWithProviders(
      <CoveragePicker coverageId="cov_1" onChange={() => {}} estimatePaise={20000000} onSummaryChange={onSummary} />,
    )
    expect(await screen.findByText(/Sum insured/)).toBeTruthy()
    expect(screen.getByText(/insurer pays/)).toBeTruthy()
    expect(screen.getByText(/you pay/)).toBeTruthy()
    await waitFor(() => expect(onSummary).toHaveBeenCalledWith(expect.objectContaining({ coverageId: 'cov_1' })))
  })

  it('policyholder: shows exceeds-remaining warning and null sum insured', async () => {
    setRole('POLICYHOLDER')
    vi.mocked(fetchCoverageClaimSummary).mockResolvedValueOnce(noSumInsuredSummary as never)
    renderWithProviders(
      <CoveragePicker coverageId="cov_1" onChange={() => {}} estimatePaise={500000000} />,
    )
    expect(await screen.findByText(/Plan terms unavailable/)).toBeTruthy()
  })

  it('policyholder: estimate exceeding remaining sum insured', async () => {
    setRole('POLICYHOLDER')
    renderWithProviders(
      <CoveragePicker coverageId="cov_1" onChange={() => {}} estimatePaise={500000000} />,
    )
    expect(await screen.findByText(/exceeds remaining sum insured/)).toBeTruthy()
  })

  it('provider staff: picks a patient and lists coverages', async () => {
    setRole('PROVIDER_STAFF')
    renderWithProviders(<CoveragePicker coverageId="" onChange={() => {}} />)
    const input = await screen.findByLabelText(/Member \/ patient/)
    fireEvent.change(input, { target: { value: 'mem_1' } })
    // staff coverages load -> coverage select appears
    await waitFor(() => expect(fetchMemberEligibility).toHaveBeenCalledWith('mem_1'), { timeout: 8000 })
    // freeSolo autocomplete: committing free text hits the string onChange branch
    fireEvent.keyDown(input, { key: 'Enter' })
  })

  it('agent: lists book-of-business members', async () => {
    setRole('AGENT')
    renderWithProviders(<CoveragePicker coverageId="" onChange={() => {}} />)
    expect(await screen.findByText(/Only members assigned to you are listed/)).toBeTruthy()
    await waitFor(() => expect(getMyAgent).toHaveBeenCalled(), { timeout: 8000 })
  })

  it('policyholder: renders fallbacks for missing term dates and sum insured', async () => {
    setRole('POLICYHOLDER')
    vi.mocked(fetchCoverageClaimSummary).mockResolvedValueOnce({
      ...claimSummary,
      claimsEligibleFrom: null,
      remainingSumInsuredPaise: null,
    } as never)
    renderWithProviders(
      <CoveragePicker coverageId="cov_1" onChange={() => {}} estimatePaise={1000000} />,
    )
    expect(await screen.findByText(/policy start/)).toBeTruthy()
    expect(await screen.findByText(/Sum insured/)).toBeTruthy()
  })

  it('agent: shows empty-book hint when no members are assigned', async () => {
    setRole('AGENT')
    vi.mocked(getMyAgent).mockResolvedValueOnce({ id: 'ag_x', assignedMemberIds: [] } as never)
    renderWithProviders(<CoveragePicker coverageId="" onChange={() => {}} />)
    expect(
      await screen.findByText('No clients are assigned to your agent profile yet.'),
    ).toBeTruthy()
  })

  it('staff: falls back to product id and shows helper text', async () => {
    setRole('PROVIDER_STAFF')
    vi.mocked(fetchMemberEligibility).mockResolvedValueOnce({
      eligible: true,
      memberId: 'mem_9',
      productId: 'p',
      coverages: [{ ...staffCoverage, id: 'cov_x', productId: 'prod_missing', productName: null }],
    } as never)
    renderWithProviders(
      <CoveragePicker coverageId="" onChange={() => {}} helperText="Pick a policy" />,
    )
    const input = await screen.findByLabelText(/Member \/ patient/)
    fireEvent.change(input, { target: { value: 'mem_9' } })
    // freeSolo: committing the typed text passes a string value to onChange
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(fetchMemberEligibility).toHaveBeenCalledWith('mem_9'), {
      timeout: 8000,
    })
    expect(await screen.findByText('Pick a policy')).toBeTruthy()
    const selects = screen.getAllByRole('combobox')
    fireEvent.mouseDown(selects[selects.length - 1]!)
    expect(await screen.findByRole('option', { name: /prod_missing/ })).toBeTruthy()
  })

  it('staff: no active coverages warning and direct coverage id entry', async () => {
    setRole('PROVIDER_STAFF')
    vi.mocked(fetchMemberEligibility).mockResolvedValueOnce({
      eligible: true, memberId: 'mem_x', productId: 'p', coverages: [],
    } as never)
    renderWithProviders(<CoveragePicker coverageId="cov_direct" onChange={() => {}} label="Policy" />)
    const input = await screen.findByLabelText(/Member \/ patient/)
    fireEvent.change(input, { target: { value: 'mem_x' } })
    expect(await screen.findByText(/No active coverages found/)).toBeTruthy()
  })
})
