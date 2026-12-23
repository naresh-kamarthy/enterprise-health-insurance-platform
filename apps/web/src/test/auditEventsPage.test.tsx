import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AuditEventsPage } from '@/features/admin/AuditEventsPage'
import { renderWithProviders, setRole, stubFetch, jsonResponse } from './helpers'

const events = [
  {
    id: 'evt_1',
    type: 'USER_LOGIN',
    subject: 'usr_admin',
    occurredAt: '2026-06-01T10:00:00.000Z',
    metadata: {},
  },
  {
    id: 'evt_2',
    type: 'USER_APPROVED',
    subject: null,
    occurredAt: '2026-06-02T10:00:00.000Z',
    metadata: {},
  },
]

function auditFetch() {
  return (url: string) => {
    if (url.includes('/api/v1/admin/audit-events')) {
      return jsonResponse({ events })
    }
    if (url.includes('/api/v1/admin/ping')) {
      return jsonResponse({ status: 'ok' })
    }
    return undefined
  }
}

describe('AuditEventsPage', () => {
  it('lists audit events and filters by type or subject', async () => {
    setRole('PLATFORM_ADMIN')
    stubFetch(auditFetch())
    renderWithProviders(<AuditEventsPage />)

    expect(await screen.findByText('USER LOGIN')).toBeTruthy()
    expect(screen.getByText('USER APPROVED')).toBeTruthy()
    expect(screen.getByText('usr_admin')).toBeTruthy()
    expect(screen.getByText('anonymous')).toBeTruthy()
    expect(await screen.findByText('Admin Gateway: OK')).toBeTruthy()

    const filter = screen.getByLabelText('Filter events')
    fireEvent.change(filter, { target: { value: 'user_login' } })
    await waitFor(() => expect(screen.queryByText('USER APPROVED')).toBeNull())
    expect(screen.getByText('USER LOGIN')).toBeTruthy()

    // subject-based filtering + no-match empty state
    fireEvent.change(filter, { target: { value: 'usr_admin' } })
    await waitFor(() => expect(screen.queryByText('USER APPROVED')).toBeNull())
    fireEvent.change(filter, { target: { value: 'zzz-no-match' } })
    expect(await screen.findByText('No matching audit events')).toBeTruthy()
  })

  it('hides admin actions for non-admin viewers', async () => {
    setRole('CLAIMS_ANALYST')
    stubFetch(auditFetch())
    renderWithProviders(<AuditEventsPage />)
    expect(await screen.findByText('USER LOGIN')).toBeTruthy()
    expect(screen.queryByText('Admin Gateway: OK')).toBeNull()
  })
})

describe('AuditEventsPage event colors and metadata', () => {
  const richEvents = [
    { id: 'e1', type: 'LOGIN_FAILED', subject: 'usr_a', occurredAt: '2026-06-01T10:00:00.000Z', metadata: { ip: '10.0.0.1', agent: { name: 'bot' }, empty: '', nil: null } },
    { id: 'e2', type: 'USER_LOGOUT', subject: null, occurredAt: '2026-06-01T11:00:00.000Z', metadata: {} },
    { id: 'e3', type: 'ROLE_ASSIGNED', subject: 'usr_b', occurredAt: '2026-06-01T12:00:00.000Z', metadata: { role: 'UNDERWRITER' } },
    { id: 'e4', type: 'COMMISSION_ACCRUED', subject: 'usr_c', occurredAt: '2026-06-01T13:00:00.000Z', metadata: { amount: 500 } },
    { id: 'e5', type: 'DEVICE_FINGERPRINT', subject: 'usr_d', occurredAt: '2026-06-01T14:00:00.000Z', metadata: {} },
  ]

  it('renders color-coded chips and metadata summaries', async () => {
    setRole('PLATFORM_ADMIN')
    stubFetch((url: string) => {
      if (url.includes('/api/v1/admin/audit-events')) return jsonResponse({ events: richEvents })
      if (url.includes('/api/v1/admin/ping')) return jsonResponse({ status: 'ok' })
      return undefined
    })
    renderWithProviders(<AuditEventsPage />)
    expect(await screen.findByText('LOGIN FAILED')).toBeTruthy()
    expect(screen.getByText('USER LOGOUT')).toBeTruthy()
    expect(screen.getByText('ROLE ASSIGNED')).toBeTruthy()
    expect(screen.getByText('COMMISSION ACCRUED')).toBeTruthy()
    expect(screen.getByText('DEVICE FINGERPRINT')).toBeTruthy()
    expect(screen.getByText(/ip: 10\.0\.0\.1/)).toBeTruthy()
    expect(screen.getByText(/role: UNDERWRITER/)).toBeTruthy()
    expect(screen.getByText(/amount: 500/)).toBeTruthy()
  })
})
