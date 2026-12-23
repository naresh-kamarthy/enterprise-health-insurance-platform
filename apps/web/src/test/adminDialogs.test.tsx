import { fireEvent, screen, waitFor } from '@testing-library/react'
import { useLocation } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import type { AdminUser, PlatformDocument } from '@ehim/contracts'
import { KycDocumentsDialog } from '@/features/admin/KycDocumentsDialog'
import {
  fetchDocumentContent,
  fetchUserKycDocuments,
  provisionAdminUser,
} from '@/features/admin/api'
import { ProvisionUserDialog } from '@/features/admin/ProvisionUserDialog'
import { VerifyEmailPage } from '@/features/auth/VerifyEmailPage'
import { verifyEmail } from '@/features/auth/api'
import { useAuthStore } from '@/features/auth/authStore'
import { chooseMuiSelect, renderWithProviders, setRole } from './helpers'

vi.mock('@/features/admin/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/admin/api')>()
  return {
    ...actual,
    fetchUserKycDocuments: vi.fn(),
    fetchDocumentContent: vi.fn(),
    provisionAdminUser: vi.fn(),
  }
})

vi.mock('@/features/auth/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/auth/api')>()
  return { ...actual, verifyEmail: vi.fn() }
})

const adminUser: AdminUser = {
  id: 'usr_admin',
  email: 'admin@example.com',
  displayName: 'Admin User',
  roles: ['PLATFORM_ADMIN'],
  mfaEnabled: false,
  status: 'PENDING',
  emailVerified: false,
}

const kycDoc: PlatformDocument = {
  id: 'doc_1',
  reference: 'DOC-1',
  subjectType: 'MEMBER_PROFILE',
  subjectId: 'mem_1',
  memberId: 'mem_1',
  fileName: 'aadhaar.pdf',
  contentType: 'application/pdf',
  sizeBytes: 2048,
  status: 'CLEAN',
  verification: {
    engine: 'tesseract',
    verdict: 'VALID',
    confidence: 95,
    summary: 'Looks valid',
    flags: [],
    verifiedAt: '2026-01-01T00:00:00.000Z',
  },
  uploadedBy: 'usr_admin',
  createdAt: '2026-01-01T00:00:00.000Z',
  scannedAt: null,
}

const dependentDoc: PlatformDocument = {
  ...kycDoc,
  id: 'doc_2',
  reference: 'DOC-2',
  subjectType: 'DEPENDENT',
  fileName: 'pan-card.png',
  contentType: 'image/png',
  status: 'QUARANTINED',
  verification: null,
}

describe('KycDocumentsDialog', () => {
  it('lists documents and opens them in a new tab', async () => {
    setRole('PLATFORM_ADMIN')
    vi.mocked(fetchUserKycDocuments).mockResolvedValue([kycDoc, dependentDoc])
    vi.mocked(fetchDocumentContent).mockResolvedValue(new Blob(['x']))
    const openSpy = vi.fn()
    vi.stubGlobal('open', openSpy)
    vi.stubGlobal('URL', Object.assign(URL, {
      createObjectURL: vi.fn(() => 'blob:fake'),
    }))

    renderWithProviders(<KycDocumentsDialog user={adminUser} onClose={vi.fn()} />)

    expect(await screen.findByText('aadhaar.pdf')).toBeTruthy()
    expect(screen.getByText('pan-card.png')).toBeTruthy()
    expect(screen.getByText(/Member profile/)).toBeTruthy()
    expect(screen.getByText(/Dependent/)).toBeTruthy()

    fireEvent.click(screen.getAllByRole('button', { name: 'View' })[0]!)
    await waitFor(() => expect(fetchDocumentContent).toHaveBeenCalledWith('doc_1'))
    await waitFor(() => expect(openSpy).toHaveBeenCalledWith('blob:fake', '_blank', 'noopener'))
  })

  it('shows empty and error states and surfaces view errors', async () => {
    setRole('PLATFORM_ADMIN')
    vi.mocked(fetchUserKycDocuments).mockResolvedValueOnce([])
    const { unmount } = renderWithProviders(
      <KycDocumentsDialog user={adminUser} onClose={vi.fn()} />,
    )
    expect(await screen.findByText('No identity documents uploaded yet.')).toBeTruthy()
    unmount()

    vi.mocked(fetchUserKycDocuments).mockResolvedValueOnce([kycDoc])
    vi.mocked(fetchDocumentContent).mockRejectedValue(new Error('Blob unavailable'))
    renderWithProviders(<KycDocumentsDialog user={adminUser} onClose={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'View' }))
    expect(await screen.findByText('Blob unavailable')).toBeTruthy()
  })

  it('shows the query error and warning status for other doc states', async () => {
    setRole('PLATFORM_ADMIN')
    vi.mocked(fetchUserKycDocuments).mockRejectedValueOnce(new Error('kyc list failed'))
    const { unmount } = renderWithProviders(
      <KycDocumentsDialog user={adminUser} onClose={vi.fn()} />,
    )
    expect(await screen.findByText('kyc list failed')).toBeTruthy()
    unmount()

    const flaggedDoc = { ...kycDoc, id: 'doc_3', status: 'FLAGGED' as const, verification: null }
    vi.mocked(fetchUserKycDocuments).mockResolvedValueOnce([flaggedDoc])
    renderWithProviders(<KycDocumentsDialog user={adminUser} onClose={vi.fn()} />)
    expect(await screen.findByText('FLAGGED')).toBeTruthy()
  })
})

describe('ProvisionUserDialog', () => {
  it('provisions a staff member', async () => {
    setRole('PLATFORM_ADMIN')
    const onClose = vi.fn()
    renderWithProviders(<ProvisionUserDialog open onClose={onClose} />)

    fireEvent.change(screen.getByLabelText(/Full name/), {
      target: { value: 'New Analyst' },
    })
    fireEvent.change(screen.getByLabelText(/^Email/), {
      target: { value: 'analyst@example.com' },
    })
    await chooseMuiSelect('Role', 'UNDERWRITER')
    fireEvent.click(screen.getByRole('button', { name: 'Send invite' }))

    await waitFor(() =>
      expect(provisionAdminUser).toHaveBeenCalledWith({
        email: 'analyst@example.com',
        displayName: 'New Analyst',
        role: 'UNDERWRITER',
      }),
    )
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(await screen.findByText('User provisioned.')).toBeTruthy()
  })

  it('validates input and surfaces api errors', async () => {
    setRole('PLATFORM_ADMIN')
    vi.mocked(provisionAdminUser).mockRejectedValue(new Error('Email already registered'))
    renderWithProviders(<ProvisionUserDialog open onClose={vi.fn()} />)

    fireEvent.change(screen.getByLabelText(/Full name/), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: 'bad' } })
    fireEvent.blur(screen.getByLabelText(/Full name/))
    fireEvent.blur(screen.getByLabelText(/^Email/))
    fireEvent.click(screen.getByRole('button', { name: 'Send invite' }))
    expect(await screen.findByText('Full name is required')).toBeTruthy()
    expect(screen.getByText('Enter a valid email address')).toBeTruthy()
    expect(screen.getAllByText('Select a role').length).toBeGreaterThan(0)

    // Valid submission hits the mocked API error path.
    fireEvent.change(screen.getByLabelText(/Full name/), {
      target: { value: 'New Analyst' },
    })
    fireEvent.change(screen.getByLabelText(/^Email/), {
      target: { value: 'analyst@example.com' },
    })
    await chooseMuiSelect('Role', 'UNDERWRITER')
    fireEvent.click(screen.getByRole('button', { name: 'Send invite' }))
    expect(await screen.findByText('Email already registered')).toBeTruthy()
  })

  it('shows the empty-role hint and a pending state while provisioning', async () => {
    setRole('PLATFORM_ADMIN')
    vi.mocked(provisionAdminUser).mockReturnValueOnce(new Promise(() => {}) as never)
    renderWithProviders(<ProvisionUserDialog open onClose={vi.fn()} />)

    expect(await screen.findByText('Select a role')).toBeTruthy()

    fireEvent.change(screen.getByLabelText(/Full name/), {
      target: { value: 'Slow User' },
    })
    fireEvent.change(screen.getByLabelText(/^Email/), {
      target: { value: 'slow@example.com' },
    })
    await chooseMuiSelect('Role', 'UNDERWRITER')
    fireEvent.click(screen.getByRole('button', { name: 'Send invite' }))
    expect(await screen.findByText('Sending invite…')).toBeTruthy()
  })
})

function PathProbe() {
  return <div data-testid="path">{useLocation().pathname}</div>
}

function renderVerifyPage() {
  return renderWithProviders(
    <>
      <VerifyEmailPage />
      <PathProbe />
    </>,
    { initialEntries: ['/verify-email'] },
  )
}

describe('VerifyEmailPage', () => {
  it('verifies the code and navigates to the profile', async () => {
    vi.mocked(verifyEmail).mockResolvedValue(undefined)
    useAuthStore.setState({
      accessToken: 'tok',
      isHydrating: false,
      principal: {
        subject: 'usr_1',
        roles: ['POLICYHOLDER'],
        displayName: 'Pending User',
        email: 'pending@example.com',
        accountStatus: 'PENDING',
      },
    })
    renderVerifyPage()

    expect(await screen.findByText('Verify your email')).toBeTruthy()
    fireEvent.change(screen.getByLabelText(/Verification code/), {
      target: { value: '123456' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Verify email' }))

    await waitFor(() => expect(screen.getByTestId('path').textContent).toBe('/profile'))
    expect(verifyEmail).toHaveBeenCalledWith('123456')
  })

  it('redirects unauthenticated users to login and renders nothing while hydrating', async () => {
    useAuthStore.setState({ accessToken: null, isHydrating: false, principal: null })
    const { unmount } = renderVerifyPage()
    await waitFor(() => expect(screen.getByTestId('path').textContent).toBe('/login'))
    unmount()

    useAuthStore.setState({ isHydrating: true })
    const { container } = renderVerifyPage()
    expect(container.querySelector('form')).toBeNull()
  })

  it('falls back to a generic email hint when the principal has no email', async () => {
    useAuthStore.setState({
      accessToken: 'tok',
      isHydrating: false,
      principal: {
        subject: 'usr_2',
        roles: ['POLICYHOLDER'],
        displayName: 'Pending User',
        accountStatus: 'PENDING',
      },
    })
    renderVerifyPage()
    expect(await screen.findByText(/your email address/)).toBeTruthy()
    useAuthStore.setState({ principal: null })
  })
})
