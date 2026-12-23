import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PaymentsPage } from '@/features/payments/PaymentsPage'
import { renderWithProviders, setRole, chooseMuiSelect, stubFetch, jsonResponse } from './helpers'

const product = {
  id: 'prod_1',
  code: 'HEALTH-IND',
  name: 'Health Individual',
  description: null,
  coverageType: 'INDIVIDUAL',
  sumInsured: 500000,
  deductible: 0,
  status: 'ACTIVE',
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
}

function makePayment(index: number, overrides: Record<string, unknown> = {}) {
  return {
    id: `pay_${String(index).padStart(9, '0')}`,
    reference: `PAY-REF-${String(index).padStart(3, '0')}`,
    memberId: 'mem_1',
    userId: 'usr_x',
    coverageId: `cov_${index}`,
    productId: 'prod_1',
    agentId: null,
    kind: 'PREMIUM',
    amountPaise: 100000 + index,
    currency: 'INR',
    status: 'SUCCEEDED',
    provider: 'mock',
    providerOrderId: null,
    providerPaymentId: null,
    checkoutUrl: null,
    clientSecret: null,
    failureReason: null,
    statusHistory: [
      {
        status: 'SUCCEEDED',
        changedAt: '2025-06-01T00:00:00.000Z',
        changedBy: 'usr_x',
        note: null,
      },
    ],
    createdBy: 'usr_x',
    createdAt: '2025-06-01T00:00:00.000Z',
    updatedAt: '2025-06-01T00:00:00.000Z',
    ...overrides,
  }
}

function paymentsFetch(payments: unknown[]) {
  return (url: string) => {
    if (url.includes('/api/v1/products')) return jsonResponse({ products: [product] })
    if (url.includes('/api/v1/members/lookup')) {
      return jsonResponse({
        members: [{ id: 'mem_1', fullName: 'Asha Rao', status: 'ACTIVE' }],
      })
    }
    if (url.includes('/api/v1/payments')) return jsonResponse({ payments })
    return undefined
  }
}

describe('PaymentsPage', () => {
  it('renders payment cards with pagination for policyholders', async () => {
    setRole('POLICYHOLDER')
    const payments = [
      makePayment(1, {
        status: 'SUCCEEDED',
        amountPaise: 250000,
      }),
      makePayment(2, {
        status: 'FAILED',
        failureReason: 'Card declined by issuer',
      }),
      makePayment(3, { status: 'PENDING' }),
      ...Array.from({ length: 7 }, (_, i) => makePayment(10 + i)),
    ]
    stubFetch(paymentsFetch(payments))
    renderWithProviders(<PaymentsPage />)

    expect(await screen.findByText('Payment history')).toBeTruthy()
    expect(await screen.findByText('PAY-REF-001')).toBeTruthy()
    expect(await screen.findByText('Card declined by issuer')).toBeTruthy()
    expect((await screen.findAllByText(/Health Individual \(HEALTH-IND\)/)).length).toBeGreaterThan(0)
    expect(await screen.findByText('₹2,500.00')).toBeTruthy()

    fireEvent.click(await screen.findByRole('button', { name: 'Go to page 2' }))
    await waitFor(() =>
      expect(screen.queryByText('PAY-REF-001')).toBeNull(),
    )
  })

  it('renders the payment table with filters for staff roles', async () => {
    setRole('PLATFORM_ADMIN')
    const payments = [
      makePayment(1, {
        status: 'FAILED',
        failureReason: 'Insufficient funds',
      }),
      makePayment(2, { status: 'SUCCEEDED', amountPaise: 500000 }),
    ]
    stubFetch(paymentsFetch(payments))
    renderWithProviders(<PaymentsPage />)

    expect(await screen.findByText('Payment records')).toBeTruthy()
    expect((await screen.findAllByText(/Asha Rao/)).length).toBeGreaterThan(0)
    expect(await screen.findByText('Insufficient funds')).toBeTruthy()
    expect((await screen.findAllByText(/Health Individual \(HEALTH-IND\)/)).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/PAY-/).length).toBeGreaterThan(0)

    await chooseMuiSelect('Status', 'FAILED')
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('status=FAILED'),
        expect.anything(),
      ),
    )

    fireEvent.change(screen.getByLabelText('Coverage ID'), {
      target: { value: 'cov_1' },
    })
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('coverageId=cov_1'),
        expect.anything(),
      ),
    )
  })

  it('shows the empty state when there are no payments', async () => {
    setRole('PLATFORM_ADMIN')
    stubFetch(paymentsFetch([]))
    renderWithProviders(<PaymentsPage />)
    expect(await screen.findByText('No payments yet')).toBeTruthy()
  })
})
