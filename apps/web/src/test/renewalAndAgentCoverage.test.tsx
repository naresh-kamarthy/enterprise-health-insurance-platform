import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Coverage } from '@ehim/contracts'
import { RenewalPanel } from '@/features/coverage/RenewalPanel'
import { AgentCoverageWorkspace } from '@/features/coverage/AgentCoverageWorkspace'
import { fetchRenewalPreview, renewCoverage, fetchDueRenewals, fetchMemberEligibility } from '@/features/coverage/api'
import { getMyAgent } from '@/features/agents/api'
import { fetchMemberDirectory } from '@/features/members/api'
import { renderWithProviders, setRole } from './helpers'

vi.mock('@/features/coverage/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/coverage/api')>()
  return {
    ...actual,
    fetchRenewalPreview: vi.fn(),
    renewCoverage: vi.fn(),
    fetchDueRenewals: vi.fn(async () => []),
    fetchMemberEligibility: vi.fn(async () => ({ eligible: false, memberId: 'm', productId: 'p', coverages: [] })),
  }
})
vi.mock('@/features/agents/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/agents/api')>()
  return { ...actual, getMyAgent: vi.fn() }
})
vi.mock('@/features/members/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/members/api')>()
  return { ...actual, fetchMemberDirectory: vi.fn(async () => []) }
})
vi.mock('@/features/products/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/products/api')>()
  return { ...actual, fetchProducts: vi.fn(async () => []) }
})

const soonCoverage = {
  id: 'cov_soon',
  coverageEnd: new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10),
} as unknown as Coverage
const farCoverage = {
  id: 'cov_far',
  coverageEnd: new Date(Date.now() + 200 * 86400000).toISOString().slice(0, 10),
} as unknown as Coverage

const renewablePreview = {
  coverageId: 'cov_soon',
  productId: 'prod_1',
  currentCoverageStart: '2025-01-01',
  currentCoverageEnd: '2025-12-31',
  renewalCoverageStart: '2026-01-01',
  renewalCoverageEnd: '2026-12-31',
  currentTotalPremiumPaise: 500000,
  rating: { premium: { totalPremiumPaise: 550000 } },
  renewable: true,
  reason: null,
}
const blockedPreview = { ...renewablePreview, renewable: false, reason: 'Grace period exceeded', rating: null }

describe('RenewalPanel', () => {
  it('renders nothing outside the renewal window', () => {
    setRole('POLICYHOLDER')
    const { container } = renderWithProviders(<RenewalPanel coverage={farCoverage} />)
    expect(container.querySelector('button')).toBeNull()
  })

  it('loads preview and confirms renewal', async () => {
    setRole('POLICYHOLDER')
    vi.mocked(fetchRenewalPreview).mockResolvedValue(renewablePreview as never)
    vi.mocked(renewCoverage).mockResolvedValue({ id: 'cov_new' } as never)
    renderWithProviders(<RenewalPanel coverage={soonCoverage} />)
    fireEvent.click(screen.getByRole('button', { name: 'Preview renewal' }))
    expect(await screen.findByText(/renewal premium/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm renewal' }))
    await waitFor(() => expect(renewCoverage).toHaveBeenCalledWith('cov_soon'))
    expect(await screen.findByText('Renewed as cov_new')).toBeTruthy()
  })

  it('surfaces a renewal error', async () => {
    setRole('POLICYHOLDER')
    vi.mocked(fetchRenewalPreview).mockResolvedValue(renewablePreview as never)
    vi.mocked(renewCoverage).mockRejectedValue(new Error('renew failed'))
    renderWithProviders(<RenewalPanel coverage={soonCoverage} />)
    fireEvent.click(screen.getByRole('button', { name: 'Preview renewal' }))
    await screen.findByText(/renewal premium/)
    fireEvent.click(screen.getByRole('button', { name: 'Confirm renewal' }))
    expect(await screen.findByText('renew failed')).toBeTruthy()
  })

  it('shows non-renewable reason and disables confirm', async () => {
    setRole('POLICYHOLDER')
    vi.mocked(fetchRenewalPreview).mockResolvedValue(blockedPreview as never)
    renderWithProviders(<RenewalPanel coverage={soonCoverage} />)
    fireEvent.click(screen.getByRole('button', { name: 'Preview renewal' }))
    expect(await screen.findByText('Grace period exceeded')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Confirm renewal' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('shows preview error', async () => {
    setRole('POLICYHOLDER')
    vi.mocked(fetchRenewalPreview).mockRejectedValue(new Error('preview failed'))
    renderWithProviders(<RenewalPanel coverage={soonCoverage} />)
    fireEvent.click(screen.getByRole('button', { name: 'Preview renewal' }))
    expect(await screen.findByText('preview failed')).toBeTruthy()
  })
})

describe('AgentCoverageWorkspace', () => {
  const bookMember = { id: 'mem_1', fullName: 'Client One', status: 'ACTIVE' }
  const agent = {
    id: 'ag_1', reference: 'AGT-9', territory: 'Mumbai',
    assignedMemberIds: ['mem_1'], status: 'ACTIVE',
  }

  it('verifies a client and shows book renewals', async () => {
    setRole('AGENT')
    vi.mocked(getMyAgent).mockResolvedValue(agent as never)
    vi.mocked(fetchMemberDirectory).mockResolvedValue([bookMember] as never)
    vi.mocked(fetchDueRenewals).mockResolvedValue([
      { id: 'cov_r', memberId: 'mem_1', productId: 'prod_1', productName: 'Gold Health', planVersion: 1, coverageType: 'INDIVIDUAL', status: 'ACTIVE', coverageEnd: new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10), members: [] },
      { id: 'cov_other', memberId: 'mem_x', productId: 'prod_1', productName: 'Other', planVersion: 1, coverageType: 'INDIVIDUAL', status: 'ACTIVE', coverageEnd: '2026-01-01', members: [] },
    ] as never)
    vi.mocked(fetchMemberEligibility).mockResolvedValue({
      eligible: true, memberId: 'mem_1', productId: 'p',
      coverages: [{ id: 'cov_1', memberId: 'mem_1', productId: 'prod_1', productName: 'Gold Health', planVersion: 2, coverageType: 'INDIVIDUAL', status: 'ACTIVE', coverageStart: '2025-01-01', coverageEnd: '2026-01-01', members: [{ memberRef: 'mem_1', fullName: 'Client One', relationship: 'SELF', dateOfBirth: '1990-01-01', age: 35, premiumPaise: 1 }] }],
    } as never)
    renderWithProviders(<AgentCoverageWorkspace />)

    // wait for book to load, pick client
    const input = await screen.findByLabelText('Client')
    fireEvent.mouseDown(input)
    fireEvent.click((await screen.findAllByText('Client One', {}, { timeout: 8000 })).at(-1)!)
    expect(await screen.findByText(/has 1 active coverage/)).toBeTruthy()
    // renewal row filtered to assigned member only
    expect(await screen.findByText(/Client One · Individual · v1/)).toBeTruthy()
    expect(screen.getByText('1 due')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Quote renewal' }))

    // Verification card claim shortcut + quick-action rows navigate.
    fireEvent.click(screen.getByRole('button', { name: 'File claim' }))
    fireEvent.click(screen.getByText('New quote'))
    fireEvent.click(screen.getByText('Browse plans'))
  })

  it('shows empty-book alert when no members assigned', async () => {
    setRole('AGENT')
    vi.mocked(getMyAgent).mockResolvedValue({ ...agent, assignedMemberIds: [] } as never)
    renderWithProviders(<AgentCoverageWorkspace />)
    expect(await screen.findByText(/No clients are assigned/)).toBeTruthy()
  })

  it('shows warning when no agent profile', async () => {
    setRole('AGENT')
    vi.mocked(getMyAgent).mockRejectedValue(new Error('no agent'))
    renderWithProviders(<AgentCoverageWorkspace />)
    expect(await screen.findByText(/no agent profile is linked/)).toBeTruthy()
  })

  it('shows loading states while the agent profile is pending', async () => {
    setRole('AGENT')
    vi.mocked(getMyAgent).mockReturnValue(new Promise(() => {}) as never)
    renderWithProviders(<AgentCoverageWorkspace />)
    expect(await screen.findByText('Loading your book of business…')).toBeTruthy()
    expect(screen.getByText('Loading…')).toBeTruthy()
  })

  it('shows the eligibility pending and error states for a selected client', async () => {
    setRole('AGENT')
    vi.mocked(getMyAgent).mockResolvedValue(agent as never)
    vi.mocked(fetchMemberDirectory).mockResolvedValue([bookMember] as never)
    vi.mocked(fetchMemberEligibility).mockReturnValue(new Promise(() => {}) as never)
    const first = renderWithProviders(<AgentCoverageWorkspace />)

    const input = await screen.findByLabelText('Client')
    fireEvent.mouseDown(input)
    fireEvent.click((await screen.findAllByText('Client One', {}, { timeout: 8000 })).at(-1)!)
    expect(await screen.findByText('Verifying coverage for Client One…')).toBeTruthy()
    first.unmount()

    vi.mocked(fetchMemberEligibility).mockRejectedValue(new Error('elig failed'))
    renderWithProviders(<AgentCoverageWorkspace />)
    const input2 = await screen.findByLabelText('Client')
    fireEvent.mouseDown(input2)
    fireEvent.click((await screen.findAllByText('Client One', {}, { timeout: 8000 })).at(-1)!)
    expect(await screen.findByText('elig failed')).toBeTruthy()
  })

  it('renders ineligible and plural-coverage eligibility results', async () => {
    setRole('AGENT')
    vi.mocked(getMyAgent).mockResolvedValue(agent as never)
    vi.mocked(fetchMemberDirectory).mockResolvedValue([bookMember] as never)
    const coverageRow = {
      id: 'cov_x', memberId: 'mem_1', productId: 'prod_1', productName: 'Gold Health',
      planVersion: 1, coverageType: 'INDIVIDUAL', status: 'ACTIVE',
      coverageStart: '2025-01-01', coverageEnd: '2026-01-01', members: [],
    }
    vi.mocked(fetchMemberEligibility).mockResolvedValue({
      eligible: false, memberId: 'mem_1', productId: 'p',
      coverages: [coverageRow, { ...coverageRow, id: 'cov_y' }],
    } as never)
    const first = renderWithProviders(<AgentCoverageWorkspace />)

    const input = await screen.findByLabelText('Client')
    fireEvent.mouseDown(input)
    fireEvent.click((await screen.findAllByText('Client One', {}, { timeout: 8000 })).at(-1)!)
    expect(await screen.findByText('No active coverage found for Client One')).toBeTruthy()
    first.unmount()

    vi.mocked(fetchMemberEligibility).mockResolvedValue({
      eligible: true, memberId: 'mem_1', productId: 'p',
      coverages: [coverageRow, { ...coverageRow, id: 'cov_y' }],
    } as never)
    renderWithProviders(<AgentCoverageWorkspace />)
    const input2 = await screen.findByLabelText('Client')
    fireEvent.mouseDown(input2)
    fireEvent.click((await screen.findAllByText('Client One', {}, { timeout: 8000 })).at(-1)!)
    expect(await screen.findByText(/has 2 active coverages/)).toBeTruthy()
  })

  it('renders renewal day variants, unknown-member labels, and a large book', async () => {
    setRole('AGENT')
    vi.mocked(getMyAgent).mockResolvedValue({
      ...agent,
      assignedMemberIds: ['mem_1', 'mem_ghost'],
      territory: null,
    } as never)
    const directory = [
      bookMember,
      ...Array.from({ length: 12 }, (_, i) => ({
        id: `mem_${i + 2}`,
        fullName: `Extra Member ${i + 2}`,
        status: 'ACTIVE',
      })),
    ]
    vi.mocked(fetchMemberDirectory).mockResolvedValue(directory as never)
    const day = (offset: number) =>
      new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10)
    vi.mocked(fetchDueRenewals).mockResolvedValue([
      { id: 'cov_near', memberId: 'mem_1', productId: 'prod_1', productName: 'Gold Health', planVersion: 1, coverageType: 'INDIVIDUAL', status: 'ACTIVE', coverageEnd: day(10), members: [] },
      { id: 'cov_far', memberId: 'mem_1', productId: 'prod_1', productName: 'Gold Health', planVersion: 1, coverageType: 'FAMILY_FLOATER', status: 'ACTIVE', coverageEnd: day(45), members: [] },
      { id: 'cov_exp', memberId: 'mem_ghost', productId: 'prod_1', productName: 'Gold Health', planVersion: 1, coverageType: 'INDIVIDUAL', status: 'ACTIVE', coverageEnd: day(-5), members: [] },
    ] as never)
    const nearDays = Math.ceil(
      (new Date(`${day(10)}T00:00:00`).getTime() - Date.now()) / 86400000,
    )
    const farDays = Math.ceil(
      (new Date(`${day(45)}T00:00:00`).getTime() - Date.now()) / 86400000,
    )
    renderWithProviders(<AgentCoverageWorkspace />)

    expect(await screen.findByText('3 due')).toBeTruthy()
    expect(await screen.findByText(`Ends in ${nearDays}d`)).toBeTruthy()
    expect(screen.getByText(`Ends in ${farDays}d`)).toBeTruthy()
    expect(screen.getByText('Expired')).toBeTruthy()
    expect(screen.getByText(/Client · Individual · v1/)).toBeTruthy()
    expect(screen.getByText('+1 more')).toBeTruthy()
    expect(screen.getByText(/Agent AGT-9/)).toBeTruthy()
  })

  it('surfaces renewal and directory errors with an empty member book', async () => {
    setRole('AGENT')
    vi.mocked(getMyAgent).mockResolvedValue(agent as never)
    vi.mocked(fetchMemberDirectory).mockRejectedValue(new Error('directory down'))
    vi.mocked(fetchDueRenewals).mockRejectedValue(new Error('renewals down'))
    renderWithProviders(<AgentCoverageWorkspace />)

    expect(await screen.findByText('renewals down')).toBeTruthy()
    expect(await screen.findByLabelText('Client')).toBeTruthy()
  })
})
