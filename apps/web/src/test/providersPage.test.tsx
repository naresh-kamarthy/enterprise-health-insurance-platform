import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ProvidersPage } from '@/features/providers/ProvidersPage'
import { renderWithProviders, setRole, chooseMuiSelect, stubFetch, jsonResponse } from './helpers'

function providerFixture(id: string, name: string, status = 'ACTIVE', type = 'HOSPITAL') {
  return {
    id,
    name,
    type,
    status,
    contactEmail: null as string | null,
    contactPhone: null as string | null,
    address: null as {
      line1: string
      line2: string | null
      city: string
      state: string
      postalCode: string
      country: string
    } | null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
}

const orgProvider = providerFixture('prov_me', 'City Hospital')

function providersFetch(
  providers: ReturnType<typeof providerFixture>[],
  options?: { patchStatus?: number; createStatus?: number; myOrg?: unknown },
) {
  return (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    if (url.includes('/api/v1/providers/me')) {
      if (options?.myOrg === null) {
        return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Provider not found' } }, 404)
      }
      return jsonResponse(options?.myOrg ?? orgProvider)
    }
    if (url.includes('/api/v1/providers') && method === 'POST') {
      if (options?.createStatus && options.createStatus >= 400) {
        return jsonResponse(
          { error: { code: 'X', message: 'Registration failed' } },
          options.createStatus,
        )
      }
      return jsonResponse(providerFixture('prov_new', 'New Org', 'PENDING'))
    }
    if (url.includes('/api/v1/providers/') && method === 'PATCH') {
      if (options?.patchStatus && options.patchStatus >= 400) {
        return jsonResponse(
          { error: { code: 'X', message: 'Status update failed' } },
          options.patchStatus,
        )
      }
      const id = url.split('/api/v1/providers/')[1]?.split('?')[0]
      return jsonResponse({ ...providerFixture(id ?? 'prov_x', 'Updated'), status: 'ACTIVE' })
    }
    if (url.includes('/api/v1/providers')) {
      return jsonResponse({ providers })
    }
    return undefined
  }
}

describe('ProvidersPage coverage', () => {
  it('provider staff with an org sees action buttons and directory cards', async () => {
    setRole('PROVIDER_STAFF')
    stubFetch(providersFetch([orgProvider, providerFixture('prov_2', 'City Clinic', 'ACTIVE', 'CLINIC')]))
    renderWithProviders(<ProvidersPage />)

    expect((await screen.findAllByText('Your organization')).length).toBeGreaterThan(0)
    expect((await screen.findAllByText('City Hospital')).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: 'Submit a claim' }))
    fireEvent.click(screen.getByRole('button', { name: 'Verify coverage' }))
  })

  it('provider staff registration surfaces API errors', async () => {
    setRole('PROVIDER_STAFF')
    stubFetch(providersFetch([], { myOrg: null, createStatus: 500 }))
    renderWithProviders(<ProvidersPage />)

    expect(
      await screen.findByText('Register your provider organization'),
    ).toBeTruthy()
    fireEvent.change(screen.getByLabelText(/Organization name/), {
      target: { value: 'Fail Org' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Register provider' }))
    expect(await screen.findByText('Registration failed')).toBeTruthy()
  })

  it('admin filters by status, searches, approves pending providers, and shows errors', async () => {
    setRole('PLATFORM_ADMIN')
    stubFetch(
      providersFetch(
        [
          providerFixture('prov_1', 'City Hospital'),
          providerFixture('prov_p', 'Pending Care', 'PENDING', 'CLINIC'),
        ],
        { patchStatus: 500 },
      ),
    )
    renderWithProviders(<ProvidersPage />)

    expect(await screen.findByText('City Hospital')).toBeTruthy()

    await chooseMuiSelect('Status', 'Suspended')
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('status=SUSPENDED'),
        expect.anything(),
      ),
    )

    const search = screen.getByLabelText('Search providers')
    fireEvent.change(search, { target: { value: 'city' } })
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('q=city'),
        expect.anything(),
      ),
    )

    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }))
    expect(await screen.findByText('Status update failed')).toBeTruthy()

    fireEvent.click(await screen.findByRole('button', { name: 'Suspend' }))
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/providers/prov_1'),
        expect.objectContaining({ method: 'PATCH' }),
      ),
    )
  })

  it('provider staff org card and directory cards render contact details', async () => {
    setRole('PROVIDER_STAFF')
    const richOrg = {
      ...orgProvider,
      contactEmail: 'org@care.example',
      contactPhone: '+91 22 5555 0100',
      address: { line1: '1 MG Road', line2: null, city: 'Pune', state: 'MH', postalCode: '411001', country: 'IN' },
    }
    const richProvider = {
      ...providerFixture('prov_3', 'Wellness Pharmacy', 'ACTIVE', 'PHARMACY'),
      contactEmail: 'rx@wellness.example',
      contactPhone: '+91 98765 43210',
      address: { line1: '5 Hill Road', line2: null, city: 'Mumbai', state: 'MH', postalCode: '400001', country: 'IN' },
    }
    stubFetch(providersFetch([richProvider], { myOrg: richOrg }))
    renderWithProviders(<ProvidersPage />)

    expect(
      await screen.findByText(/org@care\.example · \+91 22 5555 0100 · 1 MG Road, Pune, MH/),
    ).toBeTruthy()
    expect(await screen.findByText('5 Hill Road · Mumbai, MH 400001')).toBeTruthy()
    expect(await screen.findByText('rx@wellness.example · +91 98765 43210')).toBeTruthy()
  })

  it('registration button shows pending state while submitting', async () => {
    setRole('PROVIDER_STAFF')
    stubFetch((url, init) => {
      const method = init?.method ?? 'GET'
      if (url.includes('/api/v1/providers/me')) {
        return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Provider not found' } }, 404)
      }
      if (url.includes('/api/v1/providers') && method === 'POST') {
        return new Promise<Response>(() => {})
      }
      if (url.includes('/api/v1/providers')) {
        return jsonResponse({ providers: [] })
      }
      return undefined
    })
    renderWithProviders(<ProvidersPage />)

    expect(await screen.findByText('Register your provider organization')).toBeTruthy()
    fireEvent.change(screen.getByLabelText(/Organization name/), {
      target: { value: 'Slow Org' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Register provider' }))
    expect(await screen.findByText('Registering…')).toBeTruthy()
  })

  it('agent and underwriter see directory subtitles; admin combos see the admin table', async () => {
    setRole('AGENT')
    stubFetch(providersFetch([providerFixture('prov_1', 'City Hospital')]))
    const agent = renderWithProviders(<ProvidersPage />)
    expect(
      await screen.findByText(/reference a provider when filing claims for your clients/),
    ).toBeTruthy()
    agent.unmount()

    setRole('UNDERWRITER')
    stubFetch(providersFetch([providerFixture('prov_1', 'City Hospital')]))
    const uw = renderWithProviders(<ProvidersPage />)
    expect(
      await screen.findByText(
        'Verified hospitals, clinics, diagnostic centers, and pharmacies across the network.',
      ),
    ).toBeTruthy()
    uw.unmount()

    setRole('AGENT', ['PLATFORM_ADMIN'])
    stubFetch(providersFetch([providerFixture('prov_1', 'Pending Care', 'PENDING')]))
    const dualAgent = renderWithProviders(<ProvidersPage />)
    expect(await screen.findByRole('button', { name: 'Approve' })).toBeTruthy()
    expect(screen.queryByText(/reference a provider when filing claims/)).toBeNull()
    dualAgent.unmount()

    setRole('UNDERWRITER', ['PLATFORM_ADMIN'])
    stubFetch(providersFetch([providerFixture('prov_1', 'Pending Care', 'PENDING')]))
    const dualUw = renderWithProviders(<ProvidersPage />)
    expect(await screen.findByRole('button', { name: 'Approve' })).toBeTruthy()
    expect(screen.queryByText(/across the network\./)).toBeNull()
    dualUw.unmount()
  })

  it('policyholder directory paginates provider cards', async () => {
    setRole('POLICYHOLDER')
    const many = Array.from({ length: 10 }, (_, i) =>
      providerFixture(`prov_${i + 1}`, `Provider ${String(i + 1).padStart(2, '0')}`),
    )
    stubFetch(providersFetch(many))
    renderWithProviders(<ProvidersPage />)

    expect(await screen.findByText('Provider 01')).toBeTruthy()
    expect(screen.queryByText('Provider 10')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Go to page 2' }))
    expect(await screen.findByText('Provider 10')).toBeTruthy()

    // search resets to page 1
    fireEvent.change(screen.getByLabelText('Search providers'), {
      target: { value: 'Provider 01' },
    })
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('q=Provider+01'),
        expect.anything(),
      ),
    )
  })
})
