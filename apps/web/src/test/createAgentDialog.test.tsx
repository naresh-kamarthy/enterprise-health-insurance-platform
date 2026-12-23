import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CreateAgentDialog } from '@/features/agents/CreateAgentDialog'
import { renderWithProviders, setRole, stubFetch, jsonResponse } from './helpers'

const createdAgent = {
  id: 'agt_new',
  reference: 'AGT-0009',
  userId: 'usr_existing',
  fullName: 'New Agent',
  email: 'new@example.com',
  phone: '9876543210',
  agencyId: null,
  parentAgentId: null,
  licenseNumber: 'LIC-999',
  licenseExpiry: '2099-12-31',
  licenseExpired: false,
  status: 'ACTIVE',
  territory: null,
  productIds: [],
  assignedMemberIds: [],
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
  updatedAt: '2025-01-01T00:00:00.000Z',
}

const adminUser = {
  id: 'usr_existing',
  email: 'new@example.com',
  displayName: 'New Agent',
  roles: ['AGENT'],
  mfaEnabled: false,
  status: 'ACTIVE',
  emailVerified: true,
}

async function fillForm() {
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
  fireEvent.paste(within(group).getByLabelText('Day'), {
    clipboardData: { getData: () => '31/12/2099' },
  })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Register agent' }))
  return dialog
}

describe('CreateAgentDialog fallback paths', () => {
  it('links the existing AGENT account when provisioning fails', async () => {
    setRole('PLATFORM_ADMIN')
    const onCreated = vi.fn()
    const onClose = vi.fn()
    stubFetch((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      if (url.includes('/api/v1/admin/users') && method === 'POST') {
        return jsonResponse(
          { error: { code: 'CONFLICT', message: 'Email already registered' } },
          409,
        )
      }
      if (url.includes('/api/v1/admin/users')) {
        return jsonResponse({ users: [adminUser] })
      }
      if (url.includes('/api/v1/agents') && method === 'POST') {
        return jsonResponse(createdAgent)
      }
      return undefined
    })
    renderWithProviders(<CreateAgentDialog open onClose={onClose} onCreated={onCreated} />)

    await fillForm()

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/agents'),
        expect.objectContaining({ method: 'POST' }),
      ),
    )
    const agentCall = vi
      .mocked(fetch)
      .mock.calls.find(([url, init]) => String(url).includes('/api/v1/agents') && (init as RequestInit)?.method === 'POST')
    expect(JSON.parse(String((agentCall?.[1] as RequestInit)?.body))).toMatchObject({
      userId: 'usr_existing',
      email: 'new@example.com',
    })
    await screen.findByText('Agent registered.')
    expect(onCreated).toHaveBeenCalledWith(createdAgent)
    expect(onClose).toHaveBeenCalled()
  })

  it('surfaces the provisioning error when no existing agent account matches', async () => {
    setRole('PLATFORM_ADMIN')
    stubFetch((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      if (url.includes('/api/v1/admin/users') && method === 'POST') {
        return jsonResponse(
          { error: { code: 'CONFLICT', message: 'Email already registered' } },
          409,
        )
      }
      if (url.includes('/api/v1/admin/users')) {
        return jsonResponse({
          users: [{ ...adminUser, roles: ['POLICYHOLDER'], email: 'other@example.com' }],
        })
      }
      return undefined
    })
    renderWithProviders(<CreateAgentDialog open onClose={() => {}} onCreated={() => {}} />)

    await fillForm()
    expect(await screen.findByText('Email already registered')).toBeTruthy()
    expect(
      vi.mocked(fetch).mock.calls.filter(([url]) => String(url).includes('/api/v1/agents')),
    ).toHaveLength(0)
  })
})
