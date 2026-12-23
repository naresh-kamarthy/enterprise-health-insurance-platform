import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { PlatformRole } from '@ehim/contracts'
import { QuotePage } from '@/features/quotes/QuotePage'
import {
  createQuote,
  fetchActivePlanVersions,
  fetchActiveProducts,
  fetchMyDependents,
  fetchMyProfile,
  fetchQuote,
  fetchQuotes,
} from '@/features/quotes/api'
import { fetchMyAgentAssignment, getMyAgent } from '@/features/agents/api'
import {
  fetchMemberDependentsById,
  fetchMemberDirectory,
  fetchMemberProfileById,
} from '@/features/members/api'
import { useAuthStore } from '@/features/auth/authStore'
import { renderWithProviders, chooseMuiSelect, setRole } from './helpers'

vi.mock('@/features/quotes/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/quotes/api')>()
  return {
    ...actual,
    fetchActiveProducts: vi.fn(),
    fetchActivePlanVersions: vi.fn(),
    fetchMyProfile: vi.fn(),
    fetchMyDependents: vi.fn(),
    fetchQuotes: vi.fn(),
    fetchQuote: vi.fn(),
    createQuote: vi.fn(),
  }
})

vi.mock('@/features/agents/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/agents/api')>()
  return {
    ...actual,
    getMyAgent: vi.fn(),
    fetchMyAgentAssignment: vi.fn(),
  }
})

vi.mock('@/features/members/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/members/api')>()
  return {
    ...actual,
    fetchMemberDirectory: vi.fn(),
    fetchMemberProfileById: vi.fn(),
    fetchMemberDependentsById: vi.fn(),
  }
})

const product = {
  id: 'prod_1',
  code: 'HEALTH-IND',
  name: 'Health Individual',
  description: null,
  coverageType: 'INDIVIDUAL',
  sumInsured: 500000,
  deductible: 0,
  status: 'ACTIVE',
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
}

const version = {
  id: 'ver_1',
  productId: 'prod_1',
  version: 1,
  status: 'ACTIVE',
  effectiveFrom: '2025-01-01',
  effectiveTo: null,
  benefitRules: {
    sumInsured: 500000,
    roomRentCapPerDay: null,
    copayPercent: 10,
    exclusions: [],
  },
  eligibilityRules: {
    minEntryAge: 18,
    maxEntryAge: 65,
    maxChildAge: 25,
    allowedRelationships: ['SPOUSE', 'CHILD'],
    waitingPeriodDays: 30,
  },
  premiumRules: {
    basePremiumPaise: 600000,
    ageBandLoadings: [],
    dependentLoadings: [],
    familyFloaterDiscountBps: 0,
    gstBps: 1800,
  },
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
}

function makeQuote(id: string, memberCount: number) {
  const members = [
    {
      memberRef: 'self',
      fullName: 'Test Member',
      relationship: 'SELF',
      dateOfBirth: '1990-01-01',
      age: 35,
      premiumPaise: 600000,
    },
    ...(memberCount > 1
      ? [
          {
            memberRef: 'dep_1',
            fullName: 'Kid Rao',
            relationship: 'CHILD',
            dateOfBirth: '2020-01-01',
            age: 5,
            premiumPaise: 300000,
          },
        ]
      : []),
  ]
  return {
    id,
    memberId: 'mem_1',
    agentId: 'agt_1',
    agentName: 'Agent One',
    productId: 'prod_1',
    productName: 'Health Individual',
    planVersionId: 'ver_1',
    planVersion: 1,
    coverageType: 'INDIVIDUAL',
    members,
    premium: {
      basePremiumPaise: 900000,
      ageLoadingPaise: 0,
      dependentLoadingPaise: 0,
      subtotalPaise: 900000,
      floaterDiscountPaise: 0,
      taxablePaise: 900000,
      gstBps: 1800,
      gstPaise: 162000,
      totalPremiumPaise: 1062000,
    },
    status: 'QUOTED',
    underwritingStatus: 'NOT_REQUIRED',
    underwritingCaseId: null,
    expiresAt: '2026-01-01T00:00:00.000Z',
    createdAt: '2025-06-01T00:00:00.000Z',
  }
}

const quote = makeQuote('quo_1', 2)
const soloQuote = makeQuote('quo_2', 1)

const memberProfile = { id: 'mem_1', fullName: 'Test Member' }
const dependent = { id: 'dep_1', fullName: 'Kid Rao', relationship: 'CHILD' }
const agent = {
  id: 'agt_1',
  fullName: 'Agent One',
  assignedMemberIds: ['mem_1'],
}
const agentMember = { id: 'mem_1', fullName: 'Asha Rao', status: 'ACTIVE' }

function mockPolicyholderApis() {
  vi.mocked(fetchActiveProducts).mockResolvedValue([product] as never)
  vi.mocked(fetchActivePlanVersions).mockResolvedValue([version] as never)
  vi.mocked(fetchMyProfile).mockResolvedValue(memberProfile as never)
  vi.mocked(fetchMyDependents).mockResolvedValue([dependent] as never)
  vi.mocked(fetchQuotes).mockResolvedValue([quote, soloQuote] as never)
  vi.mocked(fetchQuote).mockResolvedValue(quote as never)
  vi.mocked(createQuote).mockResolvedValue(quote as never)
  vi.mocked(fetchMyAgentAssignment).mockResolvedValue({
    memberId: 'mem_1',
    agent: { id: 'agt_1', fullName: 'Agent One' },
  } as never)
}

describe('QuotePage', () => {
  it('creates a quote as a policyholder and opens the detail dialog', async () => {
    mockPolicyholderApis()
    setRole('POLICYHOLDER')
    renderWithProviders(<QuotePage />)

    expect(await screen.findByText('Quote builder')).toBeTruthy()
    expect(await screen.findByText('Your agent: Agent One')).toBeTruthy()

    await chooseMuiSelect('Health plan', /Health Individual/)
    await waitFor(() =>
      expect(fetchActivePlanVersions).toHaveBeenCalledWith('prod_1'),
    )

    fireEvent.click(await screen.findByText('Test Member (self)'))
    fireEvent.click(screen.getByRole('button', { name: 'Get quote' }))

    await waitFor(() => expect(createQuote).toHaveBeenCalled())
    expect(createQuote).toHaveBeenCalledWith(
      expect.objectContaining({ productId: 'prod_1', planVersionId: 'ver_1' }),
      expect.anything(),
    )

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Quote details')).toBeTruthy()
    fireEvent.click(within(dialog).getByLabelText('Close quote details'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    expect((await screen.findAllByText(/Test Member \+1/)).length).toBeGreaterThan(0)
  })

  it('creates a quote on behalf of an assigned member as an agent', async () => {
    mockPolicyholderApis()
    vi.mocked(getMyAgent).mockResolvedValue(agent as never)
    vi.mocked(fetchMemberDirectory).mockResolvedValue([agentMember] as never)
    vi.mocked(fetchMemberProfileById).mockResolvedValue({ fullName: 'Asha Rao' } as never)
    vi.mocked(fetchMemberDependentsById).mockResolvedValue([dependent] as never)
    vi.mocked(createQuote).mockResolvedValue(quote as never)

    setRole('AGENT')
    renderWithProviders(<QuotePage />)

    expect(await screen.findByText('Quoted as Agent One')).toBeTruthy()

    const memberInput = await screen.findByLabelText('Quoting for member')
    fireEvent.mouseDown(memberInput)
    const option = await screen.findByText('Asha Rao', {}, { timeout: 8000 })
    fireEvent.click(option)

    expect(await screen.findByText('Asha Rao (primary)')).toBeTruthy()
    fireEvent.click(screen.getByText('Asha Rao (primary)'))
    fireEvent.click(screen.getByText('Kid Rao (child)'))
    // Toggling a selected member off exercises the deselect branch.
    fireEvent.click(screen.getByText('Kid Rao (child)'))
    fireEvent.click(screen.getByText('Kid Rao (child)'))

    await chooseMuiSelect('Health plan', /Health Individual/)
    await waitFor(() =>
      expect(fetchActivePlanVersions).toHaveBeenCalledWith('prod_1'),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Get quote' }))
    await waitFor(() => expect(createQuote).toHaveBeenCalled())
    expect(createQuote).toHaveBeenCalledWith(
      expect.objectContaining({ memberId: 'mem_1', agentId: 'agt_1' }),
      expect.anything(),
    )
  })

  it('surfaces a creation error and renders a memberless quote in history', async () => {
    mockPolicyholderApis()
    vi.mocked(fetchQuotes).mockResolvedValue([
      { ...makeQuote('quo_3', 1), members: [] },
    ] as never)
    vi.mocked(createQuote).mockRejectedValue(new Error('quote engine down'))
    setRole('POLICYHOLDER')
    renderWithProviders(<QuotePage />)

    expect(await screen.findByText('Quote builder')).toBeTruthy()
    await chooseMuiSelect('Health plan', /Health Individual/)
    await waitFor(() =>
      expect(fetchActivePlanVersions).toHaveBeenCalledWith('prod_1'),
    )

    fireEvent.click(await screen.findByText('Test Member (self)'))
    fireEvent.click(screen.getByRole('button', { name: 'Get quote' }))

    expect(await screen.findByText('quote engine down')).toBeTruthy()
  })

  it('closes the quote detail dialog with Escape', async () => {
    mockPolicyholderApis()
    setRole('POLICYHOLDER')
    renderWithProviders(<QuotePage />)

    await chooseMuiSelect('Health plan', /Health Individual/)
    await waitFor(() =>
      expect(fetchActivePlanVersions).toHaveBeenCalledWith('prod_1'),
    )
    fireEvent.click(await screen.findByText('Test Member (self)'))
    fireEvent.click(screen.getByRole('button', { name: 'Get quote' }))

    const dialog = await screen.findByRole('dialog')
    fireEvent.keyDown(dialog, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('shows the pending-account notice and the unassigned-member notice', async () => {
    mockPolicyholderApis()
    vi.mocked(fetchMyAgentAssignment).mockResolvedValue({
      memberId: null,
      agent: null,
    } as never)

    useAuthStore.setState({
      principal: {
        subject: 'usr_pending',
        roles: ['POLICYHOLDER' as PlatformRole],
        displayName: 'Pending User',
        accountStatus: 'PENDING',
      },
    })
    const first = renderWithProviders(<QuotePage />)
    expect(
      await screen.findByText(/account is pending approval/i),
    ).toBeTruthy()
    first.unmount()

    setRole('POLICYHOLDER')
    renderWithProviders(<QuotePage />)
    expect(
      await screen.findByText(/not linked to an agent yet/i),
    ).toBeTruthy()
  })

  it('shows history only for a platform admin without self coverage', async () => {
    mockPolicyholderApis()
    setRole('PLATFORM_ADMIN')
    renderWithProviders(<QuotePage />)

    expect(await screen.findAllByText(/Health Individual \(HEALTH-IND\)/)).not.toHaveLength(0)
    expect(screen.queryByText('Quote builder')).toBeNull()
  })

  it('shows the scoped-binding notice for staff without quote roles', async () => {
    setRole('PROVIDER_STAFF')
    renderWithProviders(<QuotePage />)

    expect(await screen.findByText(/Member profile binding is scoped/)).toBeTruthy()
    expect(screen.queryByText('Quote builder')).toBeNull()
  })

  it('surfaces agent profile errors, pending, and missing-profile states', async () => {
    mockPolicyholderApis()
    vi.mocked(getMyAgent).mockRejectedValue(new Error('agent service down'))
    setRole('AGENT')
    const first = renderWithProviders(<QuotePage />)
    expect(await screen.findByText('agent service down')).toBeTruthy()
    first.unmount()

    vi.mocked(getMyAgent).mockResolvedValue(null as never)
    const second = renderWithProviders(<QuotePage />)
    expect(
      await screen.findByText(/No agent profile is linked to your account/),
    ).toBeTruthy()
    second.unmount()

    vi.mocked(getMyAgent).mockReturnValue(new Promise(() => {}) as never)
    renderWithProviders(<QuotePage />)
    expect(await screen.findByText('Loading your agent profile…')).toBeTruthy()
  })

  it('surfaces agent assignment lookup errors for policyholders', async () => {
    mockPolicyholderApis()
    vi.mocked(fetchMyAgentAssignment).mockRejectedValue(new Error('assignment lookup failed'))
    setRole('POLICYHOLDER')
    renderWithProviders(<QuotePage />)

    expect(await screen.findByText('assignment lookup failed')).toBeTruthy()
  })

  it('renders the pending-account notice for rejected accounts', async () => {
    mockPolicyholderApis()
    useAuthStore.setState({
      principal: {
        subject: 'usr_rejected',
        roles: ['POLICYHOLDER' as PlatformRole],
        displayName: 'Rejected User',
        accountStatus: 'REJECTED',
      },
    })
    renderWithProviders(<QuotePage />)
    expect(
      await screen.findByText(/account is pending approval/i),
    ).toBeTruthy()
  })

  it('falls back to product id and first-member labels in quote history', async () => {
    mockPolicyholderApis()
    const childOnly = {
      ...makeQuote('quo_odd', 1),
      productId: 'prod_unknown',
      members: [
        {
          memberRef: 'dep_9',
          fullName: 'Kid Rao',
          relationship: 'CHILD',
          dateOfBirth: '2020-01-01',
          age: 5,
          premiumPaise: 300000,
        },
      ],
    }
    vi.mocked(fetchQuotes).mockResolvedValue([childOnly] as never)
    setRole('POLICYHOLDER')
    renderWithProviders(<QuotePage />)

    expect(await screen.findByText('prod_unknown')).toBeTruthy()
    expect(screen.getByText(/for Kid Rao/)).toBeTruthy()
  })

  it('shows the detail error state when fetching a quote fails', async () => {
    mockPolicyholderApis()
    vi.mocked(fetchQuote).mockRejectedValue(new Error('detail unavailable'))
    setRole('POLICYHOLDER')
    renderWithProviders(<QuotePage />)

    expect(await screen.findByText('Quote builder')).toBeTruthy()
    await chooseMuiSelect('Health plan', /Health Individual/)
    await waitFor(() =>
      expect(fetchActivePlanVersions).toHaveBeenCalledWith('prod_1'),
    )
    fireEvent.click(await screen.findByText('Test Member (self)'))
    fireEvent.click(screen.getByRole('button', { name: 'Get quote' }))

    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText('detail unavailable')).toBeTruthy()
  })

  it('omits memberId when the selected agent member has no id', async () => {
    mockPolicyholderApis()
    vi.mocked(getMyAgent).mockResolvedValue(agent as never)
    vi.mocked(fetchMemberDirectory).mockResolvedValue([
      { id: '', fullName: 'Ghost Member', status: 'ACTIVE' },
    ] as never)
    vi.mocked(fetchMemberProfileById).mockResolvedValue({ fullName: 'Ghost Member' } as never)
    vi.mocked(fetchMemberDependentsById).mockResolvedValue([] as never)
    setRole('AGENT')
    renderWithProviders(<QuotePage />)

    expect(await screen.findByText('Quoted as Agent One')).toBeTruthy()

    const memberInput = await screen.findByLabelText('Quoting for member')
    fireEvent.mouseDown(memberInput)
    fireEvent.click(await screen.findByText('Ghost Member', {}, { timeout: 8000 }))

    fireEvent.click(await screen.findByText('Primary member (primary)'))
    await chooseMuiSelect('Health plan', /Health Individual/)
    await waitFor(() =>
      expect(fetchActivePlanVersions).toHaveBeenCalledWith('prod_1'),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Get quote' }))
    await waitFor(() => expect(createQuote).toHaveBeenCalled())
    expect(createQuote).toHaveBeenCalledWith(
      expect.not.objectContaining({ memberId: expect.anything() }),
      expect.anything(),
    )
  })

  it('renders an agent workspace with no assigned members and query fallbacks', async () => {
    mockPolicyholderApis()
    vi.mocked(getMyAgent).mockResolvedValue({
      ...agent,
      assignedMemberIds: [],
    } as never)
    vi.mocked(fetchQuotes).mockRejectedValue(new Error('quotes down'))
    vi.mocked(fetchActiveProducts).mockRejectedValue(new Error('products down'))
    vi.mocked(fetchMyProfile).mockRejectedValue(new Error('profile down'))
    vi.mocked(fetchMyDependents).mockRejectedValue(new Error('dependents down'))
    setRole('AGENT')
    renderWithProviders(<QuotePage />)

    expect(await screen.findByText('Quoted as Agent One')).toBeTruthy()
    expect(await screen.findByText('Primary member (primary)')).toBeTruthy()
  })

  it('renders the composer for a dual policyholder-agent without an agent profile', async () => {
    mockPolicyholderApis()
    vi.mocked(getMyAgent).mockResolvedValue(null as never)
    useAuthStore.setState({
      principal: {
        subject: 'usr_dual',
        roles: ['POLICYHOLDER' as PlatformRole, 'AGENT' as PlatformRole],
        displayName: 'Dual User',
        accountStatus: 'ACTIVE',
      },
    })
    renderWithProviders(<QuotePage />)

    expect(await screen.findByText('Quote builder')).toBeTruthy()
    expect(await screen.findByText('Primary member (primary)')).toBeTruthy()
  })
})
