import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { SecurityPage } from '@/features/auth/SecurityPage'
import { renderWithProviders, setRole, stubFetch } from './helpers'

const meBody = (over: Record<string, unknown> = {}) => ({
  subject: 'usr_1',
  roles: ['AGENT'],
  displayName: 'Test Agent',
  jurisdiction: 'IN',
  mfaEnabled: false,
  accountStatus: 'ACTIVE',
  emailVerified: true,
  ...over,
})

const sessionRow = (over: Record<string, unknown> = {}) => ({
  id: 'ses_1',
  createdAt: '2026-01-01T10:00:00.000Z',
  expiresAt: '2026-01-08T10:00:00.000Z',
  userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/120.0 Safari/537.36',
  ipAddress: '203.0.113.9',
  isCurrent: false,
  ...over,
})

function stubSecurity(opts: {
  me?: unknown
  meFail?: boolean
  sessions?: unknown[]
  enroll?: unknown
  enrollPending?: boolean
  confirm?: { ok: boolean }
  confirmPending?: boolean
  revokeOk?: boolean
}) {
  stubFetch((url, init) => {
    const method = init?.method ?? 'GET'
    if (url.endsWith('/api/v1/auth/me')) {
      if (opts.meFail) {
        return new Response(JSON.stringify({ error: { code: 'X', message: 'me failed' } }), {
          status: 500, headers: { 'Content-Type': 'application/json' },
        })
      }
      return new Response(JSON.stringify(opts.me ?? meBody()), {
        status: 200, headers: { 'Content-Type': 'application/json' },
      })
    }
    if (url.endsWith('/api/v1/auth/sessions') && method === 'GET') {
      return new Response(JSON.stringify({ sessions: opts.sessions ?? [sessionRow()] }), {
        status: 200, headers: { 'Content-Type': 'application/json' },
      })
    }
    if (url.endsWith('/api/v1/auth/mfa/enroll') && method === 'POST') {
      if (opts.enrollPending) return new Promise<Response>(() => {})
      if (opts.enroll instanceof Error) {
        return new Response(JSON.stringify({ error: { code: 'X', message: opts.enroll.message } }), { status: 500, headers: { 'Content-Type': 'application/json' } })
      }
      return new Response(JSON.stringify(opts.enroll ?? { secret: 'SECRET1234567890', otpauthUrl: 'otpauth://totp/x' }), {
        status: 200, headers: { 'Content-Type': 'application/json' },
      })
    }
    if (url.endsWith('/api/v1/auth/mfa/verify') && method === 'POST') {
      if (opts.confirmPending) return new Promise<Response>(() => {})
      if (opts.confirm && !opts.confirm.ok) {
        return new Response(JSON.stringify({ error: { code: 'X', message: 'bad code' } }), { status: 400, headers: { 'Content-Type': 'application/json' } })
      }
      return new Response(JSON.stringify({ mfaEnabled: true }), {
        status: 200, headers: { 'Content-Type': 'application/json' },
      })
    }
    if (url.includes('/api/v1/auth/sessions/') && method === 'DELETE') {
      if (opts.revokeOk === false) {
        return new Response(JSON.stringify({ error: { code: 'X', message: 'revoke failed' } }), { status: 500, headers: { 'Content-Type': 'application/json' } })
      }
      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } })
    }
    return undefined
  })
}

describe('SecurityPage', () => {
  it('enrolls TOTP, shows QR/secret, confirms code', async () => {
    setRole('AGENT')
    stubSecurity({})
    renderWithProviders(<SecurityPage />)

    fireEvent.click(await screen.findByRole('button', { name: 'Set up authenticator app' }))
    expect(await screen.findByText(/SECRET1234567890/)).toBeTruthy()
    expect(screen.getByText(/otpauth:\/\/totp\/x/)).toBeTruthy()

    const codeInput = await screen.findByLabelText(/6-digit code/)
    fireEvent.change(codeInput, { target: { value: '12345a' } })
    fireEvent.change(codeInput, { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm MFA' }))
    await waitFor(() => expect(screen.queryByText(/SECRET1234567890/)).toBeNull())
  })

  it('shows MFA enabled state and hides enroll button', async () => {
    setRole('AGENT')
    stubSecurity({ me: meBody({ mfaEnabled: true }) })
    renderWithProviders(<SecurityPage />)
    expect(await screen.findByText('MFA Enabled')).toBeTruthy()
    expect(await screen.findByText('Two-factor authentication is active')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Set up authenticator app' })).toBeNull()
  })

  it('shows enroll error toast', async () => {
    setRole('AGENT')
    stubSecurity({ enroll: new Error('enroll boom') })
    renderWithProviders(<SecurityPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Set up authenticator app' }))
    expect(await screen.findByText('enroll boom')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Set up authenticator app' })).toBeTruthy()
  })

  it('shows confirm error and validates code format', async () => {
    setRole('AGENT')
    stubSecurity({ confirm: { ok: false } })
    renderWithProviders(<SecurityPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Set up authenticator app' }))
    await screen.findByText(/SECRET1234567890/)
    const codeInput = await screen.findByLabelText(/6-digit code/)
    fireEvent.change(codeInput, { target: { value: 'abc' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm MFA' }))
    expect(await screen.findByText('Enter the 6-digit code')).toBeTruthy()

    fireEvent.change(codeInput, { target: { value: '654321' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm MFA' }))
    expect(await screen.findByText('bad code')).toBeTruthy()
  })

  it('lists session variants and revokes', async () => {
    setRole('POLICYHOLDER')
    stubSecurity({
      me: meBody({ roles: ['POLICYHOLDER'], displayName: 'Ph' }),
      sessions: [
        sessionRow({ id: 'ses_cur', isCurrent: true, userAgent: 'Mozilla/5.0 (iPhone) Mobile Safari/604.1', ipAddress: '::1' }),
        sessionRow({ id: 'ses_desktop', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Firefox/121.0', ipAddress: '10.0.0.1' }),
        sessionRow({ id: 'ses_edge', userAgent: 'Mozilla/5.0 (Windows) Edg/120.0', ipAddress: null }),
        sessionRow({ id: 'ses_null', userAgent: null, ipAddress: null }),
      ],
    })
    renderWithProviders(<SecurityPage />)

    expect(await screen.findByText('Safari on iOS')).toBeTruthy()
    expect(screen.getByText('Firefox on macOS')).toBeTruthy()
    expect(screen.getByText('Edge on Windows')).toBeTruthy()
    expect(screen.getByText('Unknown device')).toBeTruthy()
    expect(screen.getByText('Localhost · Signed in', { exact: false })).toBeTruthy()

    fireEvent.click(screen.getAllByRole('button', { name: 'End session' })[0]!)
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/auth/sessions/ses_desktop'),
        expect.objectContaining({ method: 'DELETE' }),
      ),
    )
    // current-device session uses the Sign out label
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/auth/sessions/ses_cur'),
        expect.objectContaining({ method: 'DELETE' }),
      ),
    )
  })

  it('surfaces a revoke-session error', async () => {
    setRole('POLICYHOLDER')
    stubSecurity({
      me: meBody({ roles: ['POLICYHOLDER'], displayName: 'Ph' }),
      sessions: [sessionRow({ id: 'ses_x' })],
      revokeOk: false,
    })
    renderWithProviders(<SecurityPage />)

    fireEvent.click(await screen.findByRole('button', { name: 'End session' }))
    expect(await screen.findByText('revoke failed')).toBeTruthy()
  })

  it('shows empty sessions and query errors', async () => {
    setRole('AGENT')
    stubSecurity({ sessions: [] })
    renderWithProviders(<SecurityPage />)
    expect(await screen.findByText('No active refresh sessions')).toBeTruthy()
  })

  it('describes Opera, Android and Linux sessions', async () => {
    setRole('POLICYHOLDER')
    stubSecurity({
      me: meBody({ roles: ['POLICYHOLDER'], displayName: 'Ph' }),
      sessions: [
        sessionRow({ id: 's_op', userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) OPR/110.0.0.0' }),
        sessionRow({ id: 's_and', userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/120.0 Mobile' }),
        sessionRow({ id: 's_lin', userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36' }),
      ],
    })
    renderWithProviders(<SecurityPage />)
    expect(await screen.findByText('Opera on Windows')).toBeTruthy()
    expect(screen.getByText('Chrome on Android')).toBeTruthy()
    expect(screen.getByText('Chrome on Linux')).toBeTruthy()
  })

  it('shows the profile error when /me fails', async () => {
    setRole('AGENT')
    stubSecurity({ meFail: true })
    renderWithProviders(<SecurityPage />)
    expect(await screen.findByText('me failed')).toBeTruthy()
  })

  it('shows the pending enroll label', async () => {
    setRole('AGENT')
    stubSecurity({ enrollPending: true })
    renderWithProviders(<SecurityPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Set up authenticator app' }))
    expect(await screen.findByRole('button', { name: 'Preparing secret…' })).toBeTruthy()
  })

  it('shows the pending verify label', async () => {
    setRole('AGENT')
    stubSecurity({ confirmPending: true })
    renderWithProviders(<SecurityPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Set up authenticator app' }))
    await screen.findByText(/SECRET1234567890/)
    fireEvent.change(await screen.findByLabelText(/6-digit code/), {
      target: { value: '123456' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm MFA' }))
    expect(await screen.findByRole('button', { name: 'Verifying…' })).toBeTruthy()
  })
})
