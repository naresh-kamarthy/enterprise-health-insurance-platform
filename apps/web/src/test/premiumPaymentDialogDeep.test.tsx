import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Coverage } from '@ehim/contracts'
import { PremiumPaymentDialog } from '@/features/payments/PremiumPaymentDialog'
import {
  createPayment,
  fetchPaymentProviderConfig,
  getPayment,
  resolveMockPayment,
  verifyPaymentCheckout,
} from '@/features/payments/api'
import { openRazorpayCheckout } from '@/features/payments/providerCheckout'
import { renderWithProviders } from './helpers'

vi.mock('@/features/payments/api', () => ({
  createPayment: vi.fn(),
  fetchPaymentProviderConfig: vi.fn(),
  getPayment: vi.fn(),
  resolveMockPayment: vi.fn(),
  verifyPaymentCheckout: vi.fn(),
  listPayments: vi.fn(async () => []),
}))

vi.mock('@/features/payments/providerCheckout', () => ({
  openRazorpayCheckout: vi.fn(async () => undefined),
}))

const coverage = {
  id: 'cov_1',
  memberId: 'mem_1',
  productId: 'prod_1',
  productName: 'Gold Health',
  planVersionId: 'pv_1',
  planVersion: 1,
  coverageType: 'INDIVIDUAL',
  status: 'ACTIVE',
  coverageStart: '2025-01-01',
  coverageEnd: '2099-01-01',
  premium: {
    basePremiumPaise: 400000,
    ageLoadingPaise: 0,
    dependentLoadingPaise: 0,
    subtotalPaise: 400000,
    floaterDiscountPaise: 0,
    taxablePaise: 400000,
    gstBps: 1800,
    gstPaise: 72000,
    totalPremiumPaise: 472000,
  },
  members: [
    {
      memberRef: 'mem_1',
      fullName: 'Test Member',
      relationship: 'SELF',
      dateOfBirth: '1990-01-01',
      age: 35,
      premiumPaise: 472000,
    },
  ],
} as unknown as Coverage

const mockPayment = {
  id: 'pay_1',
  coverageId: 'cov_1',
  status: 'PENDING',
  provider: 'mock',
  amountPaise: 472000,
  kind: 'PREMIUM',
  reference: 'ref_1',
}

const razorpayPayment = {
  ...mockPayment,
  id: 'pay_rz',
  provider: 'razorpay',
  providerOrderId: 'order_123',
}

function renderDialog(onClose = vi.fn()) {
  renderWithProviders(
    <PremiumPaymentDialog coverage={coverage} planLabel="Gold Health" open onClose={onClose} />,
  )
  return onClose
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('PremiumPaymentDialog deep flows', () => {
  it('shows create error and mock simulate-success then auto-closes', async () => {
    vi.mocked(fetchPaymentProviderConfig).mockResolvedValue({
      provider: 'mock',
      publicKey: null,
      mode: 'sandbox',
    })
    vi.mocked(createPayment).mockRejectedValueOnce(new Error('gateway timeout'))
    const onClose = renderDialog()

    fireEvent.click(await screen.findByRole('button', { name: /Pay ₹/ }))
    expect(await screen.findByText('gateway timeout')).toBeTruthy()

    vi.mocked(createPayment).mockResolvedValueOnce(mockPayment as never)
    vi.mocked(resolveMockPayment).mockResolvedValueOnce({
      ...mockPayment,
      status: 'SUCCEEDED',
    } as never)

    fireEvent.click(screen.getByRole('button', { name: /Pay ₹/ }))
    fireEvent.click(
      await screen.findByRole('button', { name: 'Simulate successful payment' }),
    )

    // SUCCEEDED triggers the 1500ms auto-close timer.
    await waitFor(() => expect(onClose).toHaveBeenCalled(), { timeout: 5000 })
  })

  it('covers mock simulate-failure and cancelled status panels', async () => {
    vi.mocked(fetchPaymentProviderConfig).mockResolvedValue({
      provider: 'mock',
      publicKey: null,
      mode: 'sandbox',
    })
    vi.mocked(createPayment).mockResolvedValueOnce(mockPayment as never)
    vi.mocked(resolveMockPayment)
      .mockResolvedValueOnce({ ...mockPayment, status: 'FAILED', failureReason: 'declined' } as never)
      .mockResolvedValueOnce({ ...mockPayment, status: 'CANCELLED' } as never)
    renderDialog()

    fireEvent.click(await screen.findByRole('button', { name: /Pay ₹/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Simulate failure' }))
    expect(await screen.findByText('declined')).toBeTruthy()

    // Done resets the dialog state so a new payment can be created.
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    vi.mocked(createPayment).mockResolvedValueOnce(mockPayment as never)
    fireEvent.click(await screen.findByRole('button', { name: /Pay ₹/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Simulate failure' }))
    expect((await screen.findAllByText(/cancelled/i)).length).toBeGreaterThan(0)
  })

  it('runs the razorpay checkout, verify error, and polling catch path', async () => {
    vi.mocked(fetchPaymentProviderConfig).mockResolvedValue({
      provider: 'razorpay',
      publicKey: 'rzp_test_key',
      mode: 'sandbox',
    })
    vi.mocked(createPayment).mockResolvedValueOnce(razorpayPayment as never)
    vi.mocked(verifyPaymentCheckout).mockRejectedValueOnce(new Error('signature mismatch'))
    vi.mocked(getPayment).mockRejectedValue(new Error('poll failed'))
    renderDialog()

    fireEvent.click(await screen.findByRole('button', { name: /Pay ₹/ }))

    // createMutation.onSuccess auto-invokes startProviderCheckout -> openRazorpayCheckout.
    await waitFor(() => expect(vi.mocked(openRazorpayCheckout)).toHaveBeenCalled())
    const checkoutArgs = vi.mocked(openRazorpayCheckout).mock.calls[0]?.[0]

    act(() => checkoutArgs?.onDismiss?.())

    act(() =>
      checkoutArgs.onSuccess({
        razorpay_order_id: 'order_123',
        razorpay_payment_id: 'pay_abc',
        razorpay_signature: 'sig_xyz',
      }),
    )

    // verifyMutation onError -> toast + awaitingConfirmation -> polling effect.
    expect(await screen.findByText('signature mismatch')).toBeTruthy()
    await waitFor(() => expect(vi.mocked(getPayment)).toHaveBeenCalled(), {
      timeout: 6000,
    })

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('button', { name: /Awaiting confirmation/ })).toBeTruthy()
  })

  it('shows awaiting-confirmation state when verify returns PENDING', async () => {
    vi.mocked(fetchPaymentProviderConfig).mockResolvedValue({
      provider: 'razorpay',
      publicKey: 'rzp_test_key',
      mode: 'sandbox',
    })
    vi.mocked(createPayment).mockResolvedValueOnce(razorpayPayment as never)
    vi.mocked(verifyPaymentCheckout).mockResolvedValueOnce({
      ...razorpayPayment,
      status: 'PENDING',
    } as never)
    vi.mocked(getPayment).mockResolvedValue({
      ...razorpayPayment,
      status: 'PENDING',
    } as never)
    renderDialog()

    fireEvent.click(await screen.findByRole('button', { name: /Pay ₹/ }))
    await waitFor(() => expect(vi.mocked(openRazorpayCheckout)).toHaveBeenCalled())
    const checkoutArgs = vi.mocked(openRazorpayCheckout).mock.calls[0]?.[0]
    act(() =>
      checkoutArgs?.onSuccess({
        razorpay_order_id: 'order_123',
        razorpay_payment_id: 'pay_abc',
        razorpay_signature: 'sig_xyz',
      }),
    )

    expect(
      await screen.findByRole('button', { name: /Awaiting confirmation/ }),
    ).toBeTruthy()
    await waitFor(() => expect(vi.mocked(getPayment)).toHaveBeenCalled(), {
      timeout: 6000,
    })
  })

  it('stops polling once the confirmation window times out', async () => {
    vi.mocked(fetchPaymentProviderConfig).mockResolvedValue({
      provider: 'razorpay',
      publicKey: 'rzp_test_key',
      mode: 'sandbox',
    })
    vi.mocked(createPayment).mockResolvedValueOnce(razorpayPayment as never)
    vi.mocked(verifyPaymentCheckout).mockResolvedValueOnce({
      ...razorpayPayment,
      status: 'PENDING',
    } as never)
    vi.mocked(getPayment).mockResolvedValue({
      ...razorpayPayment,
      status: 'PENDING',
    } as never)
    renderDialog()

    fireEvent.click(await screen.findByRole('button', { name: /Pay ₹/ }))
    await waitFor(() => expect(vi.mocked(openRazorpayCheckout)).toHaveBeenCalled())
    const checkoutArgs = vi.mocked(openRazorpayCheckout).mock.calls[0]?.[0]
    act(() =>
      checkoutArgs?.onSuccess({
        razorpay_order_id: 'order_123',
        razorpay_payment_id: 'pay_abc',
        razorpay_signature: 'sig_xyz',
      }),
    )
    expect(
      await screen.findByRole('button', { name: /Awaiting confirmation/ }),
    ).toBeTruthy()
    await waitFor(() => expect(vi.mocked(getPayment)).toHaveBeenCalled(), {
      timeout: 6000,
    })

    // Jump the clock past POLL_TIMEOUT_MS; the next interval tick clears it.
    const future = Date.now() + 130_000
    vi.spyOn(Date, 'now').mockReturnValue(future)
    const callsAtTimeout = vi.mocked(getPayment).mock.calls.length
    // Wait long enough for at least two poll intervals to have elapsed.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 7000))
    })
    expect(vi.mocked(getPayment).mock.calls.length).toBe(callsAtTimeout)
  }, 30000)

  it('shows the declined fallback, pending-create labels, and no-planLabel fallbacks', async () => {
    vi.mocked(fetchPaymentProviderConfig).mockResolvedValue({
      provider: 'mock',
      publicKey: null,
      mode: 'sandbox',
    })
    vi.mocked(createPayment).mockResolvedValueOnce({
      ...mockPayment,
      status: 'FAILED',
      failureReason: null,
    } as never)
    renderWithProviders(
      <PremiumPaymentDialog coverage={coverage} open onClose={vi.fn()} />,
    )

    fireEvent.click(await screen.findByRole('button', { name: /Pay ₹/ }))
    expect(
      await screen.findByText('The payment was declined by the provider.'),
    ).toBeTruthy()
    expect(screen.getByText('Health plan premium')).toBeTruthy()

    // A never-resolving create shows the pending labels.
    vi.mocked(createPayment).mockImplementationOnce(() => new Promise(() => {}))
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    fireEvent.click(await screen.findByRole('button', { name: /Pay ₹/ }))
    expect(await screen.findByText('Creating…')).toBeTruthy()
    expect(screen.getByText('Creating secure payment instruction…')).toBeTruthy()
  })

  it('uses the EHIM fallback name and auto-closes after verify SUCCEEDED', async () => {
    vi.mocked(fetchPaymentProviderConfig).mockResolvedValue({
      provider: 'razorpay',
      publicKey: 'rzp_test_key',
      mode: 'sandbox',
    })
    vi.mocked(createPayment).mockResolvedValueOnce(razorpayPayment as never)
    vi.mocked(verifyPaymentCheckout).mockResolvedValueOnce({
      ...razorpayPayment,
      status: 'SUCCEEDED',
    } as never)
    const onClose = vi.fn()
    renderWithProviders(
      <PremiumPaymentDialog coverage={coverage} open onClose={onClose} />,
    )

    fireEvent.click(await screen.findByRole('button', { name: /Pay ₹/ }))
    await waitFor(() => expect(vi.mocked(openRazorpayCheckout)).toHaveBeenCalled())
    expect(vi.mocked(openRazorpayCheckout).mock.calls[0]?.[0]?.name).toBe('EHIM')

    const checkoutArgs = vi.mocked(openRazorpayCheckout).mock.calls[0]?.[0]
    act(() =>
      checkoutArgs?.onSuccess({
        razorpay_order_id: 'order_123',
        razorpay_payment_id: 'pay_abc',
        razorpay_signature: 'sig_xyz',
      }),
    )
    await waitFor(() => expect(onClose).toHaveBeenCalled(), { timeout: 5000 })
  })

  it('skips setPayment when the poll resolves after unmount', async () => {
    vi.mocked(fetchPaymentProviderConfig).mockResolvedValue({
      provider: 'razorpay',
      publicKey: 'rzp_test_key',
      mode: 'sandbox',
    })
    vi.mocked(createPayment).mockResolvedValueOnce(razorpayPayment as never)
    vi.mocked(verifyPaymentCheckout).mockResolvedValueOnce({
      ...razorpayPayment,
      status: 'PENDING',
    } as never)
    let resolvePoll: ((value: unknown) => void) | undefined
    vi.mocked(getPayment).mockImplementation(
      () => new Promise((resolve) => { resolvePoll = resolve }) as never,
    )
    const onClose = vi.fn()
    const { unmount } = renderWithProviders(
      <PremiumPaymentDialog coverage={coverage} planLabel="Gold Health" open onClose={onClose} />,
    )

    fireEvent.click(await screen.findByRole('button', { name: /Pay ₹/ }))
    await waitFor(() => expect(vi.mocked(openRazorpayCheckout)).toHaveBeenCalled())
    const checkoutArgs = vi.mocked(openRazorpayCheckout).mock.calls[0]?.[0]
    act(() =>
      checkoutArgs?.onSuccess({
        razorpay_order_id: 'order_123',
        razorpay_payment_id: 'pay_abc',
        razorpay_signature: 'sig_xyz',
      }),
    )
    expect(
      await screen.findByRole('button', { name: /Awaiting confirmation/ }),
    ).toBeTruthy()
    await waitFor(() => expect(vi.mocked(getPayment)).toHaveBeenCalled(), {
      timeout: 6000,
    })

    unmount()
    await act(async () => {
      resolvePoll?.({ ...razorpayPayment, status: 'SUCCEEDED' })
    })
  }, 20000)
})
