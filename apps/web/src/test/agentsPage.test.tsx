import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AgentsPage } from '@/features/agents/AgentsPage'
import { renderWithProviders, setRole, chooseMuiSelect, stubFetch, jsonResponse } from './helpers'

const agent = {
  id: 'agt_1',
  reference: 'AGT-0001',
  userId: 'usr_agent',
  fullName: 'Ravi Kumar',
  email: 'ravi@example.com',
  phone: '+919999999999',
  agencyId: null,
  parentAgentId: null,
  licenseNumber: 'LIC-12345',
  licenseExpiry: '2099-01-01',
  licenseExpired: false,
  status: 'ACTIVE',
  territory: 'South',
  productIds: [],
  assignedMemberIds: ['mem_1'],
  statusHistory: [
    {
      status: 'ACTIVE',
      changedAt: '2025-01-01T00:00:00.000Z',
      changedBy: 'usr_admin',
      note: null,
    },
  ],
  createdBy: 'usr_admin',
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-06-01T00:00:00.000Z',
}

const expiredAgent = {
  ...agent,
  id: 'agt_2',
  reference: 'AGT-0002',
  fullName: 'Meena Pillai',
  licenseNumber: 'LIC-OLD',
  licenseExpiry: '2020-06-01',
  licenseExpired: true,
  assignedMemberIds: [],
}

const memberLookup = {
  members: [{ id: 'mem_1', fullName: 'Asha Rao', status: 'ACTIVE' }],
}

const memberSearch = {
  members: [{ id: 'mem_2', fullName: 'Meera Iyer', status: 'ACTIVE' }],
}

const commissions = {
  entries: [],
  summary: { accruedPaise: 0, paidPaise: 0, voidPaise: 0 },
}

const userDirectory = { users: [{ id: 'usr_admin', displayName: 'Test PLATFORM_ADMIN' }] }

function agentHistoryEntry(status: string) {
  return {
    status,
    changedAt: '2025-07-01T00:00:00.000Z',
    changedBy: 'usr_test',
    note: null,
  }
}

function adminFetch(agents: unknown[] = [agent]) {
  return (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    if (url.includes('/api/v1/auth/directory')) return jsonResponse(userDirectory)
    if (url.includes('/api/v1/members/lookup')) return jsonResponse(memberLookup)
    if (url.includes('/api/v1/members/search')) return jsonResponse(memberSearch)
    if (url.includes('/api/v1/finance/commissions')) return jsonResponse(commissions)
    if (url.includes('/api/v1/admin/users') && method === 'POST') {
      return jsonResponse({
        user: {
          id: 'usr_new',
          email: 'new@example.com',
          displayName: 'New Agent',
          roles: ['AGENT'],
          mfaEnabled: false,
          status: 'INVITED',
          emailVerified: false,
        },
      })
    }
    if (url.includes('/api/v1/admin/users')) {
      return jsonResponse({
        users: [
          {
            id: 'usr_existing',
            email: 'ravi@example.com',
            displayName: 'Ravi Kumar',
            roles: ['AGENT'],
            mfaEnabled: false,
            status: 'ACTIVE',
            emailVerified: true,
          },
        ],
      })
    }
    if (url.includes('/api/v1/agents/me')) return jsonResponse(agent)
    if (url.includes('/status') && method === 'POST') {
      return jsonResponse({
        ...agent,
        status: 'SUSPENDED',
        statusHistory: [...agent.statusHistory, agentHistoryEntry('SUSPENDED')],
      })
    }
    if (url.includes('/assignments/mem_1') && method === 'DELETE') {
      return jsonResponse({ ...agent, assignedMemberIds: [] })
    }
    if (url.includes('/assignments') && method === 'POST') {
      return jsonResponse({ ...agent, assignedMemberIds: ['mem_1', 'mem_2'] })
    }
    if (method === 'PATCH') {
      return jsonResponse({ ...agent, licenseExpiry: '2099-12-31', licenseExpired: false })
    }
    if (url.includes('/api/v1/agents') && method === 'POST') {
      return jsonResponse({ ...agent, id: 'agt_new', reference: 'AGT-NEW', userId: 'usr_new' })
    }
    if (url.includes('/api/v1/agents')) return jsonResponse({ agents })
    return undefined
  }
}

async function openAgentDetail(name: string) {
  fireEvent.click(await screen.findByText(name))
  await screen.findByText('Status history')
}

describe('AgentsPage', () => {
  it('shows a restricted warning for roles without directory access', async () => {
    setRole('POLICYHOLDER')
    renderWithProviders(<AgentsPage />)
    expect(
      await screen.findByText(/does not have access to agent management/i),
    ).toBeTruthy()
  })

  it('shows an agent their own profile and commissions', async () => {
    setRole('AGENT')
    stubFetch(adminFetch())
    renderWithProviders(<AgentsPage />)
    expect(await screen.findByText('Agent profile')).toBeTruthy()
    expect(await screen.findByText('Ravi Kumar')).toBeTruthy()
    expect(await screen.findByText('Commission earnings')).toBeTruthy()
    expect(await screen.findByText('No commission entries yet — they appear once members you enrolled generate commissionable events.')).toBeTruthy()
  })

  it('lists agents, filters by status, and manages the selected agent', async () => {
    setRole('PLATFORM_ADMIN')
    stubFetch(adminFetch([agent, expiredAgent]))
    renderWithProviders(<AgentsPage />)

    expect(await screen.findByText('Ravi Kumar')).toBeTruthy()
    expect(screen.getByText('Meena Pillai')).toBeTruthy()
    expect(screen.getByText('(expired)')).toBeTruthy()

    await chooseMuiSelect('Status', 'ACTIVE')
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('status=ACTIVE'),
        expect.anything(),
      ),
    )

    await openAgentDetail('Ravi Kumar')
    expect(await screen.findByText('Assigned members')).toBeTruthy()
    expect(await screen.findByText('Asha Rao')).toBeTruthy()

    await chooseMuiSelect('Transition to', 'SUSPENDED')
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/agents/agt_1/status'),
        expect.objectContaining({ method: 'POST' }),
      ),
    )
    await screen.findByText('Agent updated.')

    const searchInput = screen.getByPlaceholderText('Search members by name…')
    fireEvent.change(searchInput, { target: { value: 'mee' } })
    const option = await screen.findByRole('option', { name: /Meera Iyer/ })
    fireEvent.click(option)
    fireEvent.click(screen.getByRole('button', { name: 'Assign member' }))
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/agents/agt_1/assignments'),
        expect.objectContaining({ method: 'POST' }),
      ),
    )
    await screen.findByText('Agent updated.')

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/agents/agt_1/assignments/mem_1'),
        expect.objectContaining({ method: 'DELETE' }),
      ),
    )
    await screen.findByText('Agent updated.')
  })

  it('renews an expired license from the detail view', async () => {
    setRole('PLATFORM_ADMIN')
    stubFetch(adminFetch([expiredAgent]))
    renderWithProviders(<AgentsPage />)

    await openAgentDetail('Meena Pillai')
    expect(
      await screen.findByText(/license has expired\. Renew the license/i),
    ).toBeTruthy()

    const expiryField = screen.getByLabelText(/New license expiry/)
    fireEvent.change(expiryField, { target: { value: '2099-12-31' } })
    fireEvent.click(screen.getByRole('button', { name: 'Renew license' }))
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/agents/agt_2'),
        expect.objectContaining({ method: 'PATCH' }),
      ),
    )
    await screen.findByText('Agent updated.')
  })

  it('registers a new agent through the create dialog', async () => {
    setRole('PLATFORM_ADMIN')
    stubFetch(adminFetch())
    renderWithProviders(<AgentsPage />)
    await screen.findByText('Ravi Kumar')

    fireEvent.click(screen.getByRole('button', { name: 'Register agent' }))
    const dialog = await screen.findByRole('dialog')

    fireEvent.change(within(dialog).getByLabelText(/Full name/), {
      target: { value: 'New Agent' },
    })
    fireEvent.change(within(dialog).getByLabelText(/Email/), {
      target: { value: 'new@example.com' },
    })
    fireEvent.change(within(dialog).getByLabelText(/Phone/), {
      target: { value: '9876543210' },
    })
    fireEvent.change(within(dialog).getByLabelText(/License number/), {
      target: { value: 'LIC-999' },
    })

    const group = within(dialog).getByRole('group', { name: /License expiry/ })
    fireEvent.click(group)
    const day = within(group).getByLabelText('Day')
    fireEvent.paste(day, { clipboardData: { getData: () => '31/12/2099' } })

    fireEvent.change(within(dialog).getByLabelText(/Agency ID/), {
      target: { value: 'agency_1' },
    })
    fireEvent.change(within(dialog).getByLabelText(/Parent agent ID/), {
      target: { value: 'agt_parent' },
    })
    fireEvent.change(within(dialog).getByLabelText(/Territory/), {
      target: { value: 'West' },
    })

    fireEvent.click(within(dialog).getByRole('button', { name: 'Register agent' }))

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/admin/users'),
        expect.objectContaining({ method: 'POST' }),
      ),
    )
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/agents'),
        expect.objectContaining({ method: 'POST' }),
      ),
    )
    await screen.findByText('Agent registered.')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('paginates the agent directory', async () => {
    setRole('PLATFORM_ADMIN')
    const manyAgents = Array.from({ length: 11 }, (_, i) => ({
      ...agent,
      id: `agt_pg_${i}`,
      reference: `AGT-PG-${i}`,
      fullName: `Agent Number ${i}`,
    }))
    stubFetch(adminFetch(manyAgents))
    renderWithProviders(<AgentsPage />)

    expect(await screen.findByText('Agent Number 0', {}, { timeout: 15000 })).toBeTruthy()
    expect(screen.queryByText('Agent Number 10')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Go to page 2' }))
    expect(await screen.findByText('Agent Number 10')).toBeTruthy()
    expect(screen.queryByText('Agent Number 0')).toBeNull()
  })
})
