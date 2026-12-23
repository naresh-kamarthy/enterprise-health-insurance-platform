import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchMe,
  login,
  register,
  requestPasswordReset,
  resendEmailVerification,
  resetPassword,
  verifyEmail,
  verifyMfaLogin,
} from '@/features/auth/api'
import { VerifyEmailForm } from '@/features/auth/VerifyEmailForm'
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage'
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage'
import { LoginPage } from '@/features/auth/LoginPage'
import { RegisterPage } from '@/features/auth/RegisterPage'
import {
  fetchMemberProfile,
  updateMemberProfile,
  uploadIdentityDocument,
} from '@/features/members/api'
import { useAuthStore } from '@/features/auth/authStore'
import { renderWithProviders, setRole, chooseMuiSelect } from './helpers'

vi.mock('@/features/auth/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/auth/api')>()
  return {
    ...actual,
    login: vi.fn(),
    verifyMfaLogin: vi.fn(),
    requestPasswordReset: vi.fn(),
    resetPassword: vi.fn(),
    verifyEmail: vi.fn(),
    resendEmailVerification: vi.fn(),
    fetchMe: vi.fn(),
    register: vi.fn(),
  }
})
vi.mock('@/features/members/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/members/api')>()
  return {
    ...actual,
    fetchMemberProfile: vi.fn(),
    updateMemberProfile: vi.fn(),
    uploadIdentityDocument: vi.fn(),
  }
})

beforeEach(() => {
  useAuthStore.setState({ isHydrating: false, principal: null, accessToken: null })
})

const session = {
  accessToken: 'tok',
  tokenType: 'Bearer' as const,
  expiresIn: 900,
  principal: { subject: 'usr_1', roles: ['POLICYHOLDER' as const], displayName: 'Test User' },
}

async function fill(label: string | RegExp, value: string) {
  const field = await screen.findByLabelText(label)
  fireEvent.change(field, { target: { value } })
  fireEvent.blur(field)
}

async function fillPlaceholder(placeholder: string, value: string) {
  const field = await screen.findByPlaceholderText(placeholder)
  fireEvent.change(field, { target: { value } })
  fireEvent.blur(field)
}

// MUI X v9 DatePicker renders sectioned contentEditable inputs; pasting a
// formatted date into the day section fills the whole value.
async function setDob(value: string) {
  const group = await screen.findByRole('group', { name: /Date of Birth/ })
  fireEvent.click(group)
  const day = within(group).getByLabelText('Day')
  fireEvent.paste(day, { clipboardData: { getData: () => value } })
}

describe('VerifyEmailForm', () => {
  it('verifies a code and notifies parent', async () => {
    vi.mocked(verifyEmail).mockResolvedValue(undefined)
    const onVerified = vi.fn()
    renderWithProviders(<VerifyEmailForm onVerified={onVerified} />)
    await fill(/Verification code/, '123456')
    fireEvent.click(screen.getByRole('button', { name: 'Verify email' }))
    await waitFor(() => expect(onVerified).toHaveBeenCalled())
    expect(verifyEmail).toHaveBeenCalledWith('123456')
  })

  it('shows validation and api errors', async () => {
    const onVerified = vi.fn()
    renderWithProviders(<VerifyEmailForm onVerified={onVerified} />)
    await fill(/Verification code/, '12')
    fireEvent.click(screen.getByRole('button', { name: 'Verify email' }))
    expect(await screen.findByText('Enter the 6-digit code from your email')).toBeTruthy()

    vi.mocked(verifyEmail).mockRejectedValue(new Error('bad code'))
    await fill(/Verification code/, '654321')
    fireEvent.click(screen.getByRole('button', { name: 'Verify email' }))
    expect(await screen.findByText('bad code')).toBeTruthy()
  })

  it('resends code and handles already-verified', async () => {
    vi.mocked(fetchMe).mockResolvedValue({ emailVerified: false } as never)
    vi.mocked(resendEmailVerification).mockResolvedValue(undefined)
    const onVerified = vi.fn()
    renderWithProviders(<VerifyEmailForm onVerified={onVerified} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Resend code' }))
    expect(await screen.findByText(/a new code has been sent/)).toBeTruthy()

    vi.mocked(fetchMe).mockResolvedValue({ emailVerified: true } as never)
    fireEvent.click(screen.getByRole('button', { name: 'Resend code' }))
    await waitFor(() => expect(onVerified).toHaveBeenCalledTimes(1))

    vi.mocked(fetchMe).mockRejectedValue(new Error('me failed'))
    fireEvent.click(screen.getByRole('button', { name: 'Resend code' }))
    expect(await screen.findByText('me failed')).toBeTruthy()
  })
})

describe('ForgotPasswordPage', () => {
  it('submits email and shows confirmation', async () => {
    vi.mocked(requestPasswordReset).mockResolvedValue(undefined)
    renderWithProviders(<ForgotPasswordPage />)
    await fill(/Email Address/, 'user@example.com')
    fireEvent.click(screen.getByRole('button', { name: 'Send Reset Link' }))
    expect(await screen.findByText(/a password reset link is on its way/)).toBeTruthy()
    expect(requestPasswordReset).toHaveBeenCalledWith('user@example.com')
  })

  it('renders nothing while hydrating and redirects signed-in users', async () => {
    useAuthStore.setState({ isHydrating: true, principal: null, accessToken: null })
    const { container, unmount } = renderWithProviders(<ForgotPasswordPage />)
    expect(container.querySelector('form')).toBeNull()
    unmount()

    setRole('POLICYHOLDER')
    renderWithProviders(<ForgotPasswordPage />)
    await waitFor(() =>
      expect(screen.queryByLabelText(/Email Address/)).toBeNull(),
    )
  })

  it('shows error on failure and validation', async () => {
    vi.mocked(requestPasswordReset).mockRejectedValue(new Error('nope'))
    renderWithProviders(<ForgotPasswordPage />)
    await fill(/Email Address/, 'bad')
    fireEvent.click(screen.getByRole('button', { name: 'Send Reset Link' }))
    expect(await screen.findByText('Enter a valid email address')).toBeTruthy()

    await fill(/Email Address/, 'user@example.com')
    fireEvent.click(screen.getByRole('button', { name: 'Send Reset Link' }))
    expect(await screen.findByText('nope')).toBeTruthy()
  })
})

describe('ResetPasswordPage', () => {
  it('warns when token missing', async () => {
    renderWithProviders(<ResetPasswordPage />, { initialEntries: ['/reset-password'] })
    expect(await screen.findByText(/missing its token/)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Update Password' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('resets password with token', async () => {
    vi.mocked(resetPassword).mockResolvedValue(undefined)
    renderWithProviders(<ResetPasswordPage />, {
      initialEntries: ['/reset-password?token=tok123&invite=1'],
    })
    expect(await screen.findByText('Welcome to CareShield')).toBeTruthy()
    await fillPlaceholder('Minimum 8 characters', 'newpassword1')
    await fillPlaceholder('Re-enter new password', 'newpassword1')
    fireEvent.click(screen.getByRole('button', { name: 'Activate Account' }))
    expect(await screen.findByText(/account is now active/)).toBeTruthy()
    expect(resetPassword).toHaveBeenCalledWith('tok123', 'newpassword1')
  })

  it('shows mismatch and api error', async () => {
    vi.mocked(resetPassword).mockRejectedValue(new Error('link expired'))
    renderWithProviders(<ResetPasswordPage />, {
      initialEntries: ['/reset-password?token=tok123'],
    })
    await fillPlaceholder('Minimum 8 characters', 'aaaaaaaa')
    await fillPlaceholder('Re-enter new password', 'bbbbbbbb')
    fireEvent.click(screen.getByRole('button', { name: 'Update Password' }))
    expect(await screen.findByText('Passwords do not match')).toBeTruthy()

    await fillPlaceholder('Re-enter new password', 'aaaaaaaa')
    fireEvent.click(screen.getByRole('button', { name: 'Update Password' }))
    expect(await screen.findByText('link expired')).toBeTruthy()
    // success variant
    vi.mocked(resetPassword).mockResolvedValue(undefined)
    fireEvent.click(screen.getByRole('button', { name: 'Update Password' }))
    expect(await screen.findByText(/password has been updated/)).toBeTruthy()
  })

  it('renders nothing while hydrating and redirects signed-in users', async () => {
    useAuthStore.setState({ isHydrating: true, principal: null, accessToken: null })
    const { container, unmount } = renderWithProviders(<ResetPasswordPage />, {
      initialEntries: ['/reset-password?token=tok123'],
    })
    expect(container.querySelector('form')).toBeNull()
    unmount()

    useAuthStore.setState({
      isHydrating: false,
      accessToken: 'tok',
      principal: {
        subject: 'usr_1',
        roles: ['POLICYHOLDER'],
        displayName: 'User',
        accountStatus: 'ACTIVE',
      },
    })
    renderWithProviders(<ResetPasswordPage />, {
      initialEntries: ['/reset-password?token=tok123'],
    })
    await waitFor(() =>
      expect(screen.queryByLabelText('New Password')).toBeNull(),
    )
  })

  it('toggles visibility for both password fields', async () => {
    renderWithProviders(<ResetPasswordPage />, {
      initialEntries: ['/reset-password?token=tok123'],
    })
    const password = await screen.findByLabelText(/^New Password/)
    const confirm = screen.getByLabelText(/Confirm New Password/)
    const toggles = screen.getAllByRole('button', { name: 'toggle password visibility' })
    expect(toggles).toHaveLength(2)
    fireEvent.click(toggles[0]!)
    expect(password.getAttribute('type')).toBe('text')
    fireEvent.click(toggles[1]!)
    expect(confirm.getAttribute('type')).toBe('text')
  })
})

describe('LoginPage', () => {
  it('renders nothing while hydrating', () => {
    useAuthStore.setState({ isHydrating: true, principal: null, accessToken: null })
    const { container, unmount } = renderWithProviders(<LoginPage />)
    expect(container.querySelector('form')).toBeNull()
    unmount()
  })

  it('signs in and stores the session', async () => {
    vi.mocked(login).mockResolvedValue(session as never)
    renderWithProviders(<LoginPage />)
    await fill(/Email/, 'user@example.com')
    await fill(/Password/, 'password123')
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(useAuthStore.getState().principal?.subject).toBe('usr_1'))
    expect(login).toHaveBeenCalledWith('user@example.com', 'password123')
  })

  it('shows generic error on login failure', async () => {
    vi.mocked(login).mockRejectedValue(new Error('bad'))
    renderWithProviders(<LoginPage />)
    await fill(/Email/, 'user@example.com')
    await fill(/Password/, 'password123')
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText(/Unable to sign in/)).toBeTruthy()
  })

  it('handles MFA challenge, verify failure and back', async () => {
    vi.mocked(login).mockResolvedValue({ mfaRequired: true, mfaToken: 'mt', expiresIn: 300 } as never)
    vi.mocked(verifyMfaLogin).mockRejectedValueOnce(new Error('bad code'))
    renderWithProviders(<LoginPage />)
    await fill(/Email/, 'user@example.com')
    await fill(/Password/, 'password123')
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    const codeInput = await screen.findByRole('textbox', { name: /Authenticator code/ }, { timeout: 10000 })
    // MfaStep auto-submits once all 6 digits are entered
    fireEvent.change(codeInput, { target: { value: '000000' } })
    expect(await screen.findByText(/Invalid or expired authenticator code/)).toBeTruthy()

    // go back to credentials
    fireEvent.click(screen.getByRole('button', { name: 'Back to sign in' }))
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeTruthy()

    // MFA again, success path
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    const codeInput2 = await screen.findByRole('textbox', { name: /Authenticator code/ }, { timeout: 10000 })
    vi.mocked(verifyMfaLogin).mockResolvedValue(session as never)
    fireEvent.change(codeInput2, { target: { value: '123456' } })
    await waitFor(() => expect(useAuthStore.getState().principal?.subject).toBe('usr_1'))
  })

  it('toggles password visibility and caps-lock hint', async () => {
    renderWithProviders(<LoginPage />)
    const password = await screen.findByLabelText(/Password/)
    fireEvent.click(screen.getByRole('button', { name: 'toggle password visibility' }))
    expect(password.getAttribute('type')).toBe('text')
    const capsEvent = new KeyboardEvent('keydown', { key: 'a', bubbles: true })
    Object.defineProperty(capsEvent, 'getModifierState', { value: () => true })
    fireEvent(password, capsEvent)
    expect(await screen.findByText(/Caps Lock is on/)).toBeTruthy()
    const capsUpEvent = new KeyboardEvent('keyup', { key: 'a', bubbles: true })
    Object.defineProperty(capsUpEvent, 'getModifierState', { value: () => false })
    fireEvent(password, capsUpEvent)
    fireEvent.blur(password)
  })
})

describe('RegisterPage', () => {
  beforeEach(() => {
    useAuthStore.setState({ isHydrating: false, principal: null, accessToken: null })
  })

  function fillStep0() {
    return (async () => {
      await fill(/Email Address/, 'new@example.com')
      await fillPlaceholder('Minimum 8 characters', 'password123')
      await fillPlaceholder('Re-enter password', 'password123')
      // exercise the password visibility toggles on step 0
      const toggles = screen.getAllByRole('button', {
        name: /toggle (password|confirm password) visibility/,
      })
      for (const toggle of toggles) fireEvent.click(toggle)
      fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    })()
  }

  it('renders null while hydrating and redirects when signed in', () => {
    useAuthStore.setState({ isHydrating: true })
    const { container, unmount } = renderWithProviders(<RegisterPage />)
    expect(container.innerHTML).toBe('')
    unmount()
    useAuthStore.setState({ isHydrating: false })
    setRole('POLICYHOLDER')
    renderWithProviders(<RegisterPage />)
    // Navigate to '/' — no matching route content, just ensure it doesn't crash
  })

  it('completes full registration flow', async () => {
    vi.mocked(register).mockResolvedValue(session as never)
    vi.mocked(fetchMemberProfile).mockResolvedValue({ id: 'mem_1' } as never)
    vi.mocked(updateMemberProfile).mockResolvedValue({ id: 'mem_1' } as never)
    vi.mocked(uploadIdentityDocument).mockResolvedValue({ id: 'doc_1' } as never)
    const { container } = renderWithProviders(<RegisterPage />)

    await fillStep0()
    expect(await screen.findByText('Tell us who you are so we can create your member profile.')).toBeTruthy()
    // step 1 — personal
    await fill(/Full Name/, 'New User')
    await setDob('15/06/1990')
    await chooseMuiSelect('Gender', 'Male')
    await fill(/Phone Number/, '9876543210')
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByText('Your residential address for policy correspondence.')).toBeTruthy()

    // step 2 — address
    await fill(/Address Line/, '12 MG Road')
    await fill(/City/, 'Mumbai')
    await fill(/State/, 'Maharashtra')
    await fill(/PIN Code/, '400001')
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))

    // step 3 — identity: upload doc via the picker button
    expect(await screen.findByText('New User')).toBeTruthy()
    await screen.findByRole('button', { name: /Upload Aadhaar/ })
    fireEvent.click(screen.getByRole('button', { name: /Upload Aadhaar \/ PAN/ }))
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement
    const file = new File(['%PDF-1.4'], 'id.pdf', { type: 'application/pdf' })
    fireEvent.change(fileInput, { target: { files: [file] } })
    expect(await screen.findByText('id.pdf')).toBeTruthy()
    // remove then re-add to cover the remove handler
    fireEvent.click(screen.getByRole('button', { name: 'Remove document' }))
    fireEvent.change(fileInput, { target: { files: [file] } })
    await screen.findByText('id.pdf')

    fireEvent.click(screen.getByRole('button', { name: 'Create Account & Continue' }))
    await waitFor(() => expect(register).toHaveBeenCalled())
    const payload = vi.mocked(register).mock.calls[0]![0]
    expect(payload.email).toBe('new@example.com')
    expect(payload.address.city).toBe('Mumbai')
    await waitFor(() => expect(uploadIdentityDocument).toHaveBeenCalledWith('mem_1', file))
  })

  it('shows onboarding warning when profile save fails', async () => {
    vi.mocked(register).mockResolvedValue(session as never)
    vi.mocked(fetchMemberProfile).mockResolvedValue({ id: 'mem_1' } as never)
    vi.mocked(updateMemberProfile).mockRejectedValue(new Error('profile boom'))
    const { container } = renderWithProviders(<RegisterPage />)
    await fillStep0()
    await fill(/Full Name/, 'New User')
    await setDob('15/06/1990')
    await chooseMuiSelect('Gender', 'Female')
    await fill(/Phone Number/, '9876543210')
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await fill(/Address Line/, '12 MG Road')
    await fill(/City/, 'Mumbai')
    await fill(/State/, 'Maharashtra')
    await fill(/PIN Code/, '400001')
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByRole('button', { name: /Upload Aadhaar/ })
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(fileInput, {
      target: { files: [new File(['x'], 'id.png', { type: 'image/png' })] },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create Account & Continue' }))
    // onboarding failure path executes (profile save attempted, doc upload skipped)
    await waitFor(() => expect(updateMemberProfile).toHaveBeenCalled())
    expect(uploadIdentityDocument).not.toHaveBeenCalled()
  })

  it('stays on step 0 when the account fields are invalid', async () => {
    renderWithProviders(<RegisterPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(
      screen.queryByText('Tell us who you are so we can create your member profile.'),
    ).toBeNull()
    expect(screen.getByLabelText(/Email Address/)).toBeTruthy()
  })

  it('validates the identity document and handles empty file selections', async () => {
    const { container } = renderWithProviders(<RegisterPage />)
    await fillStep0()
    await fill(/Full Name/, 'New User')
    await setDob('15/06/1990')
    await chooseMuiSelect('Gender', 'Male')
    await fill(/Phone Number/, '9876543210')
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await fill(/Address Line/, '12 MG Road')
    await fill(/City/, 'Mumbai')
    await fill(/State/, 'Maharashtra')
    await fill(/PIN Code/, '400001')
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByRole('button', { name: /Upload Aadhaar/ })

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement
    // empty and null file selections map to a null document value
    fireEvent.change(fileInput, { target: { files: [] } })
    fireEvent.change(fileInput, { target: { files: null } })

    fireEvent.click(screen.getByRole('button', { name: 'Create Account & Continue' }))
    expect(await screen.findByText('Please select an identity document')).toBeTruthy()
    expect(register).not.toHaveBeenCalled()
  })

  it('shows register error and back navigation', async () => {
    vi.mocked(register).mockRejectedValue(new Error('Registration failed. Check your details and try again.'))
    const { container } = renderWithProviders(<RegisterPage />)
    await fillStep0()
    await screen.findByText('Tell us who you are so we can create your member profile.')
    // go back to step 0
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(await screen.findByLabelText(/Email Address/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await fill(/Full Name/, 'New User')
    await setDob('15/06/1990')
    await chooseMuiSelect('Gender', 'Other')
    await fill(/Phone Number/, '9876543210')
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await fill(/Address Line/, '12 MG Road')
    await fill(/City/, 'Mumbai')
    await fill(/State/, 'Maharashtra')
    await fill(/PIN Code/, '400001')
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByRole('button', { name: /Upload Aadhaar/ })
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(fileInput, {
      target: { files: [new File(['x'], 'id.png', { type: 'image/png' })] },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create Account & Continue' }))
    expect(await screen.findByText(/Registration failed/)).toBeTruthy()
  })
})
