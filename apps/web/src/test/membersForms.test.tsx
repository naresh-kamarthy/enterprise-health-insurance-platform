import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Dependent, MemberProfile } from '@ehim/contracts'
import { DependentsPanel } from '@/features/members/DependentsPanel'
import { MemberProfileForm } from '@/features/members/MemberProfileForm'
import { MemberProfilePage } from '@/features/members/MemberProfilePage'
import { useAuthStore } from '@/features/auth/authStore'
import { chooseMuiSelect, jsonResponse, renderWithProviders, setRole, stubFetch } from './helpers'

vi.mock('@/features/claims/DocumentsPanel', () => ({
  DocumentsPanel: () => <div data-testid="documents-panel" />,
}))

const dependent: Dependent = {
  id: 'dep_1',
  memberId: 'mem_1',
  fullName: 'Asha Rao',
  relationship: 'SPOUSE',
  dateOfBirth: '1990-05-10',
  gender: 'FEMALE',
  phone: null,
  status: 'ACTIVE',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const removedDependent: Dependent = {
  ...dependent,
  id: 'dep_2',
  fullName: 'Old Dependent',
  status: 'REMOVED',
}

const profile: MemberProfile = {
  id: 'mem_1',
  userId: 'usr_1',
  fullName: 'Meera Iyer',
  dateOfBirth: '1992-03-14',
  gender: 'FEMALE',
  phone: '+919876543210',
  email: 'meera@example.com',
  address: {
    line1: '12 MG Road',
    line2: null,
    city: 'Bengaluru',
    state: 'Karnataka',
    postalCode: '560001',
    country: 'IN',
  },
  status: 'ACTIVE',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
}

async function setDob(value: string) {
  const group = await screen.findByRole('group', { name: /date of birth/i })
  fireEvent.click(group)
  const day = within(group).getByLabelText('Day')
  fireEvent.paste(day, { clipboardData: { getData: () => value } })
}

describe('DependentsPanel', () => {
  it('shows the empty state when there are no active dependents', async () => {
    stubFetch({ '/api/v1/members/me/dependents': { dependents: [] } })
    renderWithProviders(<DependentsPanel />)
    expect(await screen.findByText('No active dependents')).toBeTruthy()
  })

  it('lists active dependents and hides removed ones', async () => {
    stubFetch({
      '/api/v1/members/me/dependents': { dependents: [dependent, removedDependent] },
    })
    renderWithProviders(<DependentsPanel />)
    expect(await screen.findByText(/Asha Rao \(SPOUSE\)/)).toBeTruthy()
    expect(screen.queryByText(/Old Dependent/)).toBeNull()
  })

  it('adds a dependent via the form', async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    stubFetch((url, init) => {
      calls.push({ url, init })
      if (url.includes('/api/v1/members/me/dependents') && init?.method === 'POST') {
        return jsonResponse(dependent, 201)
      }
      if (url.includes('/api/v1/members/me/dependents')) {
        return jsonResponse({ dependents: [dependent] })
      }
      return undefined
    })
    renderWithProviders(<DependentsPanel />)
    await screen.findByText(/Asha Rao \(SPOUSE\)/)

    fireEvent.change(screen.getByLabelText(/Dependent full name/), {
      target: { value: 'Ravi Kumar' },
    })
    await chooseMuiSelect('Relationship', 'Child')
    await chooseMuiSelect('Gender', 'Male')
    await setDob('15/06/2015')
    fireEvent.click(screen.getByRole('button', { name: 'Add dependent' }))

    await waitFor(() => {
      const post = calls.find((c) => c.init?.method === 'POST')
      expect(post).toBeTruthy()
      expect(JSON.parse(String(post?.init?.body))).toMatchObject({
        fullName: 'Ravi Kumar',
        relationship: 'CHILD',
        gender: 'MALE',
      })
    })
  })

  it('removes a dependent', async () => {
    const calls: string[] = []
    stubFetch((url, init) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`)
      if (url.includes('/api/v1/members/me/dependents') && init?.method === 'DELETE') {
        return new Response(null, { status: 204 })
      }
      if (url.includes('/api/v1/members/me/dependents')) {
        return jsonResponse({ dependents: [dependent] })
      }
      return undefined
    })
    renderWithProviders(<DependentsPanel />)
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }))
    await waitFor(() =>
      expect(calls.some((c) => c.startsWith('DELETE /api/v1/members/me/dependents/dep_1'))).toBe(true),
    )
  })

  it('surfaces add and remove errors', async () => {
    stubFetch((url, init) => {
      if (init?.method === 'DELETE') {
        return jsonResponse({ error: { code: 'X', message: 'Cannot remove dependent' } }, 400)
      }
      if (init?.method === 'POST') {
        return jsonResponse({ error: { code: 'X', message: 'Duplicate dependent' } }, 400)
      }
      if (url.includes('/api/v1/members/me/dependents')) {
        return jsonResponse({ dependents: [dependent] })
      }
      return undefined
    })
    renderWithProviders(<DependentsPanel />)
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }))
    expect(await screen.findByText('Cannot remove dependent')).toBeTruthy()

    // Add form -> POST fails with 'Duplicate dependent'.
    fireEvent.change(screen.getByLabelText(/Dependent full name/), {
      target: { value: 'Ravi Kumar' },
    })
    await chooseMuiSelect('Relationship', 'Child')
    await chooseMuiSelect('Gender', 'Male')
    await setDob('15/06/2015')
    fireEvent.click(screen.getByRole('button', { name: 'Add dependent' }))
    expect(await screen.findByText('Duplicate dependent')).toBeTruthy()
  })
})

describe('MemberProfileForm', () => {
  it('submits the updated profile', async () => {
    setRole('POLICYHOLDER')
    const calls: { url: string; init?: RequestInit }[] = []
    stubFetch((url, init) => {
      calls.push({ url, init })
      if (url.includes('/api/v1/members/me') && init?.method === 'PATCH') {
        return jsonResponse(profile)
      }
      return undefined
    })
    renderWithProviders(<MemberProfileForm profile={profile} />)

    fireEvent.change(screen.getByLabelText(/Full name/), { target: { value: 'Meera Iyer Nair' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }))

    await waitFor(() => {
      const patch = calls.find((c) => c.init?.method === 'PATCH')
      expect(patch).toBeTruthy()
      expect(JSON.parse(String(patch?.init?.body))).toMatchObject({
        fullName: 'Meera Iyer Nair',
        email: 'meera@example.com',
        address: { city: 'Bengaluru', country: 'IN' },
      })
    })
    expect(await screen.findByText('Profile updated.')).toBeTruthy()
  })

  it('shows validation errors for invalid input', async () => {
    setRole('POLICYHOLDER')
    stubFetch({})
    renderWithProviders(<MemberProfileForm profile={profile} />)

    fireEvent.change(screen.getByLabelText(/Full name/), { target: { value: '' } })
    fireEvent.blur(screen.getByLabelText(/Full name/))
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'not-an-email' } })
    fireEvent.blur(screen.getByLabelText(/Email/))
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }))

    expect(await screen.findByText('Full name is required')).toBeTruthy()
    expect(screen.getByText('Enter a valid email address')).toBeTruthy()
  })

  it('disables inputs and submit when disabled', () => {
    setRole('POLICYHOLDER')
    renderWithProviders(<MemberProfileForm profile={profile} disabled />)
    expect(screen.getByRole('button', { name: 'Save profile' })).toHaveProperty('disabled', true)
    expect(screen.getByLabelText(/Full name/)).toHaveProperty('disabled', true)
  })

  it('handles sparse profile fields and the pending save label', async () => {
    setRole('POLICYHOLDER')
    stubFetch(() => new Promise<Response>(() => {}))
    renderWithProviders(
      <MemberProfileForm
        profile={{
          ...profile,
          dateOfBirth: null,
          email: null,
          phone: null,
          address: null,
        } as MemberProfile}
      />,
    )

    fireEvent.change(screen.getByLabelText(/Full name/), { target: { value: 'Meera Iyer' } })
    await setDob('15/06/1990')
    await chooseMuiSelect('Gender', 'Female')
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'meera@example.com' } })
    fireEvent.change(screen.getByLabelText(/Phone/), { target: { value: '9876543210' } })
    fireEvent.change(screen.getByLabelText(/Address line/), { target: { value: '12 MG Road' } })
    fireEvent.change(screen.getByLabelText(/City/), { target: { value: 'Mumbai' } })
    fireEvent.change(screen.getByLabelText(/State/), { target: { value: 'Maharashtra' } })
    fireEvent.change(screen.getByLabelText(/PIN code/), { target: { value: '400001' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }))
    expect(await screen.findByRole('button', { name: 'Saving…' })).toBeTruthy()
  })

  it('surfaces update errors', async () => {
    setRole('POLICYHOLDER')
    stubFetch(() =>
      jsonResponse({ error: { code: 'X', message: 'Profile update failed' } }, 400),
    )
    renderWithProviders(<MemberProfileForm profile={profile} />)
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }))
    expect(await screen.findByText('Profile update failed')).toBeTruthy()
  })
})

describe('MemberProfilePage', () => {
  function stubMemberProfile(body: unknown) {
    stubFetch((url) =>
      url.includes('/api/v1/members/me') ? jsonResponse(body) : undefined,
    )
  }

  it('shows account-status alerts for restricted accounts', async () => {
    setRole('POLICYHOLDER')
    useAuthStore.setState({
      principal: {
        subject: 'usr_ph',
        roles: ['POLICYHOLDER'],
        displayName: 'Ph',
        accountStatus: 'REJECTED',
      },
    })
    stubMemberProfile(profile)
    const { container } = renderWithProviders(<MemberProfilePage />)
    expect(await screen.findByText(/not approved during review/)).toBeTruthy()

    useAuthStore.setState({
      principal: { subject: 'usr_ph', roles: ['POLICYHOLDER'], displayName: 'Ph', accountStatus: 'PENDING' },
    })
    expect(await screen.findByText(/pending admin approval/)).toBeTruthy()

    useAuthStore.setState({
      principal: { subject: 'usr_ph', roles: ['POLICYHOLDER'], displayName: 'Ph', accountStatus: 'INVITED' },
    })
    expect(await screen.findByText(/invitation is still pending/)).toBeTruthy()
    const avatars = Array.from(container.querySelectorAll('.MuiAvatar-root'))
    expect(avatars.some((a) => a.textContent === 'MI')).toBe(true)
  })

  it('renders single-word and empty-name initials', async () => {
    setRole('POLICYHOLDER')
    stubMemberProfile({ ...profile, fullName: 'Cher' })
    const first = renderWithProviders(<MemberProfilePage />)
    await waitFor(() =>
      expect(
        Array.from(first.container.querySelectorAll('.MuiAvatar-root')).some(
          (a) => a.textContent === 'C',
        ),
      ).toBe(true),
    )
    first.unmount()

    stubMemberProfile({ ...profile, fullName: ' ' })
    const second = renderWithProviders(<MemberProfilePage />)
    await waitFor(() =>
      expect(
        Array.from(second.container.querySelectorAll('.MuiAvatar-root')).some(
          (a) => a.textContent === 'M',
        ),
      ).toBe(true),
    )
  })

  it('shows the profile query error', async () => {
    setRole('POLICYHOLDER')
    stubFetch(() =>
      jsonResponse({ error: { code: 'X', message: 'profile load failed' } }, 500),
    )
    renderWithProviders(<MemberProfilePage />)
    expect(await screen.findByText('profile load failed')).toBeTruthy()
  })
})
