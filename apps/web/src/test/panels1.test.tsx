import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Coverage } from '@ehim/contracts'
import { PolicyAdminPanel } from '@/shared/components/PolicyAdminPanel'
import { MfaStep } from '@/features/auth/MfaStep'
import { cancelCoverage, reinstateCoverage } from '@/features/coverage/api'
import { renderWithProviders, setRole } from './helpers'

vi.mock('@/features/coverage/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/coverage/api')>()
  return {
    ...actual,
    cancelCoverage: vi.fn(async () => ({})),
    reinstateCoverage: vi.fn(async () => ({})),
  }
})

const activeCoverage = {
  id: 'cov_1',
  status: 'ACTIVE',
} as unknown as Coverage
const cancelledCoverage = {
  id: 'cov_2',
  status: 'CANCELLED',
  cancelledAt: '2025-06-01T00:00:00.000Z',
  cancellationReason: 'Member request',
} as unknown as Coverage
const expiredCoverage = { id: 'cov_3', status: 'EXPIRED' } as unknown as Coverage

describe('PolicyAdminPanel', () => {
  it('cancels an active policy with a reason', async () => {
    setRole('PLATFORM_ADMIN')
    renderWithProviders(<PolicyAdminPanel coverage={activeCoverage} />)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel policy' }))
    fireEvent.change(screen.getByLabelText(/Cancellation reason/), { target: { value: 'Duplicate cover' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm cancellation' }))
    await waitFor(() => expect(cancelCoverage).toHaveBeenCalledWith('cov_1', 'Duplicate cover'))
  })

  it('cancels without a reason and backs out', async () => {
    setRole('PLATFORM_ADMIN')
    renderWithProviders(<PolicyAdminPanel coverage={activeCoverage} />)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel policy' }))
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel policy' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm cancellation' }))
    await waitFor(() => expect(cancelCoverage).toHaveBeenCalledWith('cov_1', undefined))
  })

  it('reinstates a cancelled policy', async () => {
    setRole('PLATFORM_ADMIN')
    renderWithProviders(<PolicyAdminPanel coverage={cancelledCoverage} />)
    expect(screen.getByText(/Cancelled/)).toBeTruthy()
    expect(screen.getByText(/Member request/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Reinstate policy' }))
    fireEvent.change(screen.getByLabelText(/Reinstatement reason/), { target: { value: 'Renewed contract' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm reinstatement' }))
    await waitFor(() => expect(reinstateCoverage).toHaveBeenCalledWith('cov_2', 'Renewed contract'))
  })

  it('shows reason validation error for overlong reason', async () => {
    setRole('PLATFORM_ADMIN')
    renderWithProviders(<PolicyAdminPanel coverage={activeCoverage} />)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel policy' }))
    fireEvent.change(screen.getByLabelText(/Cancellation reason/), { target: { value: 'x'.repeat(600) } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm cancellation' }))
    expect(await screen.findByText(/500 characters or fewer/)).toBeTruthy()
    expect(cancelCoverage).not.toHaveBeenCalled()
  })

  it('renders nothing for non-active non-cancelled statuses', () => {
    setRole('PLATFORM_ADMIN')
    const { container } = renderWithProviders(<PolicyAdminPanel coverage={expiredCoverage} />)
    expect(container.querySelector('button')).toBeNull()
  })
})

describe('MfaStep', () => {
  it('accepts pasted code and auto-submits', async () => {
    const onVerify = vi.fn(async () => true)
    const onBack = vi.fn()
    renderWithProviders(<MfaStep onVerify={onVerify} onBack={onBack} />)

    const first = screen.getByLabelText('Authenticator code digit 1')
    fireEvent.paste(first, { clipboardData: { getData: () => '123456' } })
    await waitFor(() => expect(onVerify).toHaveBeenCalledWith('123456'))
  })

  it('types digits across boxes and submits', async () => {
    const onVerify = vi.fn(async () => true)
    renderWithProviders(<MfaStep onVerify={onVerify} onBack={() => {}} />)
    const boxes = screen.getAllByRole('textbox')
    fireEvent.change(boxes[0]!, { target: { value: '1' } })
    fireEvent.change(boxes[1]!, { target: { value: '2' } })
    fireEvent.change(boxes[2]!, { target: { value: '3' } })
    fireEvent.change(boxes[3]!, { target: { value: '4' } })
    fireEvent.change(boxes[4]!, { target: { value: '5' } })
    fireEvent.change(boxes[5]!, { target: { value: '6' } })
    await waitFor(() => expect(onVerify).toHaveBeenCalledWith('123456'))
  })

  it('handles multi-digit input, backspace, arrows, and invalid code', async () => {
    const onVerify = vi.fn(async () => false)
    renderWithProviders(<MfaStep onVerify={onVerify} onBack={() => {}} />)
    const boxes = screen.getAllByRole('textbox')

    // paste non-digits only -> ignored
    fireEvent.paste(boxes[0]!, { clipboardData: { getData: () => 'abc' } })
    // multi-char change fills subsequent boxes
    fireEvent.change(boxes[0]!, { target: { value: '12' } })
    // backspace on filled box clears it
    fireEvent.keyDown(boxes[1]!, { key: 'Backspace' })
    // arrow navigation
    fireEvent.keyDown(boxes[0]!, { key: 'ArrowRight' })
    fireEvent.keyDown(boxes[1]!, { key: 'ArrowLeft' })
    // fill remaining
    fireEvent.change(boxes[0]!, { target: { value: '9' } })
    fireEvent.change(boxes[1]!, { target: { value: '9' } })
    fireEvent.change(boxes[2]!, { target: { value: '9' } })
    fireEvent.change(boxes[3]!, { target: { value: '9' } })
    fireEvent.change(boxes[4]!, { target: { value: '9' } })
    fireEvent.change(boxes[5]!, { target: { value: '9' } })
    await waitFor(() => expect(onVerify).toHaveBeenCalled())
    expect(await screen.findByText(/Incorrect code/)).toBeTruthy()
  })

  it('clears a digit via change, backspaces on empty box, and ignores incomplete submit', async () => {
    const onVerify = vi.fn(async () => true)
    renderWithProviders(<MfaStep onVerify={onVerify} onBack={() => {}} />)
    const boxes = screen.getAllByRole('textbox')

    fireEvent.change(boxes[0]!, { target: { value: '5' } })
    // clearing the input empties the digit slot
    fireEvent.change(boxes[0]!, { target: { value: '' } })
    // backspace on an empty box moves focus to the previous box
    fireEvent.keyDown(boxes[2]!, { key: 'Backspace' })
    // submitting the form with an incomplete code is a no-op
    const form = boxes[0]!.closest('form')!
    fireEvent.submit(form)
    expect(onVerify).not.toHaveBeenCalled()
  })

  it('handles edge branches: empty first-box backspace, end arrow, short paste', async () => {
    const onVerify = vi.fn(async () => true)
    renderWithProviders(<MfaStep onVerify={onVerify} onBack={() => {}} />)
    const boxes = screen.getAllByRole('textbox')

    // backspace on an empty first box does not move focus
    fireEvent.keyDown(boxes[0]!, { key: 'Backspace' })
    // arrow-right on the last box does not move focus
    fireEvent.keyDown(boxes[5]!, { key: 'ArrowRight' })
    // short paste fills the prefix and pads the rest with empty digits
    fireEvent.paste(boxes[0]!, { clipboardData: { getData: () => '123' } })
    expect(document.activeElement).toBe(boxes[3])
    // incomplete code does not submit
    expect(onVerify).not.toHaveBeenCalled()
  })

  it('submit button disabled until complete; back button works', async () => {
    const onBack = vi.fn()
    renderWithProviders(<MfaStep onVerify={vi.fn(async () => true)} onBack={onBack} />)
    const submit = screen.getByRole('button', { name: /Verify & Sign In/ })
    expect((submit as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: /Back to sign in/ }))
    expect(onBack).toHaveBeenCalled()
  })
})
