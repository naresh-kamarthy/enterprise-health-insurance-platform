import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Coverage, Payment } from '@ehim/contracts'
import { PremiumPaymentDialog } from '@/features/payments/PremiumPaymentDialog'
import {
  createPayment,
  fetchPaymentProviderConfig,
  getPayment,
  resolveMockPayment,
  verifyPaymentCheckout,
} from '@/features/payments/api'
import { openRazorpayCheckout } from '@/features/payments/providerCheckout'
import { renderWithProviders, setRole } from './helpers'

vi.mock('@/features/payments/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/payments/api')>()
  return {
    ...actual,
    createPayment: vi.fn(),
    fetchPaymentProviderConfig: vi.fn(async () => ({ provider: 'mock', publicKey: null, mode: 'sandbox' })),
    getPayment: vi.fn(),
    resolveMockPayment: vi.fn(),
    verifyPaymentCheckout: vi.fn(),
  }
})
vi.mock('@/features/payments/providerCheckout', () => ({
  openRazorpayCheckout: vi.fn(async () => {}),
}))

const coverage = {
  id: 'cov_1',
  memberId: 'mem_1',
  productId: 'prod_1',
  planVersionId: 'pv_1',
  coverageType: 'INPATIENT',
  status: 'ACTIVE',
  coverageStart: '2025-01-01',
  coverageEnd: '2026-01-01',
  planVersion: 'v1',
  premium: {
    basePremiumPaise: 400000,
    ageLoadingPaise: 0,
    dependentLoadingPaise: 0,
    floaterDiscountPaise: 0,
    taxablePaise: 400000,
    gstBps: 1800,
    gstPaise: 72000,
    totalPremiumPaise: 472000,
    currency: 'INR',
  },
  productName: 'Gold Health',
  members: [
    { memberId: 'mem_1', fullName: 'Test Member', displayName: 'Test Member', relationship: 'SELF', dateOfBirth: '1990-01-01' },
    { memberId: 'mem_2', fullName: 'Spouse One', displayName: 'Spouse One', relationship: 'SPOUSE', dateOfBirth: '1992-01-01' },
  ],
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
} as unknown as Coverage

const floaterCoverage = {
  ...coverage,
  premium: {
    ...coverage.premium,
    ageLoadingPaise: 50000,
    dependentLoadingPaise: 20000,
    floaterDiscountPaise: 30000,
    taxablePaise: 440000,
    gstPaise: 79200,
    totalPremiumPaise: 519200,
  },
} as unknown as Coverage

const basePayment = {
  id: 'pay_1',
  reference: 'PAY-1',
  memberId: 'mem_1',
  userId: 'usr_1',
  coverageId: 'cov_1',
  productId: 'prod_1',
  agentId: null,
  kind: 'PREMIUM',
  amountPaise: 472000,
  currency: 'INR',
  status: 'PENDING',
  provider: 'mock',
  providerOrderId: null,
  providerPaymentId: null,
  checkoutUrl: null,
  clientSecret: null,
  failureReason: null,
  statusHistory: [],
  createdBy: 'usr_1',
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
} as unknown as Payment

const razorpayPayment = {
  ...basePayment,
  id: 'pay_rzp',
  provider: 'razorpay',
  providerOrderId: 'order_1',
} as unknown as Payment

function renderDialog(cov: Coverage | null = coverage, onClose = vi.fn()) {
  setRole('POLICYHOLDER')
  return renderWithProviders(
    <PremiumPaymentDialog coverage={cov} planLabel="Gold Health v1" open onClose={onClose} />,
  )
}

describe('PremiumPaymentDialog extended', () => {
  it('shows full premium breakdown incl. loadings and floater discount', async () => {
    renderDialog(floaterCoverage)
    expect(await screen.findByText('Age loadings')).toBeTruthy()
    expect(screen.getByText('Dependent loadings')).toBeTruthy()
    expect(screen.getByText('Floater discount')).toBeTruthy()
    expect(screen.getByText('Covered members: Test Member, Spouse One')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Pay ₹/ }))
    await waitFor(() => expect(createPayment).toHaveBeenCalledWith({ coverageId: 'cov_1', kind: 'PREMIUM' }))
  })

  it('renders dialog without coverage', async () => {
    renderDialog(null)
    expect(await screen.findByText('Pay premium')).toBeTruthy()
    expect((screen.getByRole('button', { name: /Pay ₹0/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('shows create error', async () => {
    vi.mocked(createPayment).mockRejectedValueOnce(new Error('provider down'))
    renderDialog()
    fireEvent.click(await screen.findByRole('button', { name: /Pay ₹/ }))
    expect(await screen.findByText('provider down')).toBeTruthy()
  })

  it('mock payment: simulate failure then success', async () => {
    vi.mocked(createPayment).mockResolvedValue(basePayment)
    const failed = { ...basePayment, status: 'FAILED', failureReason: 'Card declined' } as Payment
    vi.mocked(resolveMockPayment).mockResolvedValueOnce(failed)
    renderDialog()
    fireEvent.click(await screen.findByRole('button', { name: /Pay ₹/ }))
    await screen.findByText('development provider')
    fireEvent.click(screen.getByRole('button', { name: 'Simulate failure' }))
    await waitFor(() => expect(resolveMockPayment).toHaveBeenCalledWith('pay_1', 'FAILED'))
    expect(await screen.findByText('Card declined')).toBeTruthy()
    // 'Done' button for terminal status
    expect(screen.getByRole('button', { name: 'Done' })).toBeTruthy()
  })

  it('mock payment succeeded auto-closes dialog', async () => {
    vi.mocked(createPayment).mockResolvedValue(basePayment)
    const succeeded = { ...basePayment, status: 'SUCCEEDED' } as Payment
    vi.mocked(resolveMockPayment).mockResolvedValue(succeeded)
    const onClose = vi.fn()
    renderDialog(coverage, onClose)
    fireEvent.click(await screen.findByRole('button', { name: /Pay ₹/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Simulate successful payment' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled(), { timeout: 8000 })
  })

  it('razorpay pending: awaiting confirmation polls and shows pay-again', async () => {
    vi.mocked(fetchPaymentProviderConfig).mockResolvedValue({ provider: 'razorpay', publicKey: 'rzp_key', mode: 'sandbox' } as never)
    vi.mocked(createPayment).mockResolvedValue(razorpayPayment)
    vi.mocked(verifyPaymentCheckout).mockResolvedValue({ ...razorpayPayment, status: 'PENDING' } as Payment)
    vi.mocked(getPayment).mockResolvedValue({ ...razorpayPayment, status: 'PENDING' } as Payment)
    vi.mocked(openRazorpayCheckout).mockImplementation(async (opts) => {
      opts.onSuccess({ razorpay_order_id: 'order_1', razorpay_payment_id: 'pay_x', razorpay_signature: 'sig' })
    })
    renderDialog()
    fireEvent.click(await screen.findByRole('button', { name: /Pay ₹/ }))
    await waitFor(() => expect(openRazorpayCheckout).toHaveBeenCalled())
    await waitFor(() => expect(verifyPaymentCheckout).toHaveBeenCalled())
    // awaiting confirmation -> button label
    expect(await screen.findByRole('button', { name: 'Awaiting confirmation…' })).toBeTruthy()
    expect(await screen.findByText(/Waiting for the provider to confirm/)).toBeTruthy()
  })

  it('razorpay retry checkout after dismiss', async () => {
    vi.mocked(createPayment).mockResolvedValue(razorpayPayment)
    vi.mocked(fetchPaymentProviderConfig).mockResolvedValue({ provider: 'razorpay', publicKey: 'rzp_key', mode: 'sandbox' } as never)
    vi.mocked(openRazorpayCheckout).mockImplementation(async (opts: { onDismiss?: () => void }) => {
      opts.onDismiss?.()
    })
    renderDialog()
    fireEvent.click(await screen.findByRole('button', { name: /Pay ₹/ }))
    const payBtn = await screen.findByRole('button', { name: /Pay securely/ })
    fireEvent.click(payBtn)
    await waitFor(() => expect(openRazorpayCheckout).toHaveBeenCalledTimes(2))
  })

  it('surfaces mock resolve errors', async () => {
    vi.mocked(createPayment).mockResolvedValue(basePayment)
    vi.mocked(resolveMockPayment).mockRejectedValue(new Error('Resolve failed'))
    renderDialog()
    fireEvent.click(await screen.findByRole('button', { name: /Pay ₹/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Simulate failure' }))
    expect(await screen.findByText('Resolve failed')).toBeTruthy()
  })

  it('surfaces checkout verification errors and keeps awaiting confirmation', async () => {
    vi.mocked(createPayment).mockResolvedValue(razorpayPayment)
    vi.mocked(fetchPaymentProviderConfig).mockResolvedValue({ provider: 'razorpay', publicKey: 'rzp_key', mode: 'sandbox' } as never)
    vi.mocked(verifyPaymentCheckout).mockRejectedValue(new Error('Signature mismatch'))
    vi.mocked(openRazorpayCheckout).mockImplementation(async (opts) => {
      opts.onSuccess({ razorpay_order_id: 'order_1', razorpay_payment_id: 'pay_x', razorpay_signature: 'sig' })
    })
    renderDialog()
    fireEvent.click(await screen.findByRole('button', { name: /Pay ₹/ }))
    expect(await screen.findByText('Signature mismatch')).toBeTruthy()
    expect(await screen.findByRole('button', { name: 'Awaiting confirmation…' })).toBeTruthy()
  })

  it('reports when razorpay checkout is not configured', async () => {
    vi.mocked(fetchPaymentProviderConfig).mockResolvedValue({ provider: 'razorpay', publicKey: null, mode: 'sandbox' } as never)
    vi.mocked(createPayment).mockResolvedValue(razorpayPayment)
    renderDialog()
    fireEvent.click(await screen.findByRole('button', { name: /Pay ₹/ }))
    expect(await screen.findByText('Razorpay checkout is not configured')).toBeTruthy()
    expect(openRazorpayCheckout).not.toHaveBeenCalled()
  })

  it('polls payment status while awaiting provider confirmation', async () => {
    vi.mocked(createPayment).mockResolvedValue(razorpayPayment)
    vi.mocked(fetchPaymentProviderConfig).mockResolvedValue({ provider: 'razorpay', publicKey: 'rzp_key', mode: 'sandbox' } as never)
    vi.mocked(verifyPaymentCheckout).mockResolvedValue({ ...razorpayPayment, status: 'PENDING' } as Payment)
    vi.mocked(getPayment).mockResolvedValue({ ...razorpayPayment, status: 'PENDING' } as Payment)
    vi.mocked(openRazorpayCheckout).mockImplementation(async (opts) => {
      opts.onSuccess({ razorpay_order_id: 'order_1', razorpay_payment_id: 'pay_x', razorpay_signature: 'sig' })
    })
    renderDialog()
    fireEvent.click(await screen.findByRole('button', { name: /Pay ₹/ }))
    await screen.findByRole('button', { name: 'Awaiting confirmation…' })
    await waitFor(() => expect(getPayment).toHaveBeenCalledWith('pay_rzp'), { timeout: 8000 })
  }, 15000)

  it('cancel button closes and resets', async () => {
    const onClose = vi.fn()
    renderDialog(coverage, onClose)
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('shows refunded/cancelled payment states', async () => {
    const refunded = { ...basePayment, status: 'REFUNDED' } as Payment
    vi.mocked(createPayment).mockResolvedValue(refunded)
    renderDialog()
    fireEvent.click(await screen.findByRole('button', { name: /Pay ₹/ }))
    expect(await screen.findByText(/was refunded/)).toBeTruthy()
  })
})
