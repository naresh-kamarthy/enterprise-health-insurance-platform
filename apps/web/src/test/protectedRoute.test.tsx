import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Route, Routes } from 'react-router'
import { ProtectedRoute } from '@/features/auth/ProtectedRoute'
import { renderWithProviders, setRole } from './helpers'
import { useAuthStore } from '@/features/auth/authStore'

function routes(allowedRoles?: readonly ('UNDERWRITER' | 'POLICYHOLDER')[]) {
  return (
    <Routes>
      <Route element={<ProtectedRoute allowedRoles={allowedRoles as never} />}>
        <Route path="/claims" element={<div>claims-page</div>} />
      </Route>
      <Route path="/profile" element={<div>profile-page</div>} />
      <Route path="/login" element={<div>login-page</div>} />
      <Route path="/" element={<div>home-page</div>} />
    </Routes>
  )
}

describe('ProtectedRoute', () => {
  it('renders nothing while hydrating', () => {
    useAuthStore.setState({ isHydrating: true, principal: null, accessToken: null })
    const { container } = renderWithProviders(routes(), { initialEntries: ['/claims'] })
    expect(container.querySelector('div > *')).toBeNull()
  })

  it('redirects anonymous users to login', () => {
    renderWithProviders(routes(), { initialEntries: ['/claims'] })
    expect(screen.getByText('login-page')).toBeTruthy()
  })

  it('redirects pending accounts away from restricted paths', () => {
    useAuthStore.setState({
      accessToken: 't',
      isHydrating: false,
      principal: {
        subject: 'u1',
        roles: ['POLICYHOLDER'],
        displayName: 'Pending',
        accountStatus: 'PENDING',
      },
    })
    renderWithProviders(routes(), { initialEntries: ['/claims'] })
    expect(screen.getByText('profile-page')).toBeTruthy()
  })

  it('shows the access-restricted card and returns to dashboard', () => {
    setRole('POLICYHOLDER')
    renderWithProviders(routes(['UNDERWRITER'] as never), { initialEntries: ['/claims'] })

    expect(screen.getByText('Access restricted')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Return to dashboard' }))
    expect(screen.getByText('home-page')).toBeTruthy()
  })
})
