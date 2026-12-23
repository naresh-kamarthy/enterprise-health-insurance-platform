import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Coverage } from '@ehim/contracts'
import { PolicyAdminPanel } from '@/shared/components/PolicyAdminPanel'
import { renderWithProviders, stubFetch, jsonResponse } from './helpers'

function makeCoverage(status: 'ACTIVE' | 'CANCELLED'): Coverage {
  return {
    id: 'cov_1',
    memberId: 'mem_1',
    userId: 'usr_1',
    agentId: null,
    quoteId: 'quo_1',
    productId: 'prod_1',
    productName: 'Gold Health',
    planVersionId: 'pv_1',
    planVersion: 1,
    coverageType: 'INDIVIDUAL',
    members: [
      {
        memberRef: 'mem_1',
        fullName: 'Test Member',
        relationship: 'SELF',
        dateOfBirth: '1990-01-01',
        age: 35,
        premiumPaise: 500000,
      },
    ],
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
    status,
    consents: [
      { kind: 'TERMS_OF_SERVICE', version: '1.0', acceptedAt: '2025-01-01T00:00:00.000Z' },
    ],
    coverageStart: '2025-01-01',
    coverageEnd: '2026-01-01',
    previousCoverageId: null,
    activatedAt: '2025-01-01T00:00:00.000Z',
    renewalAcceptedAt: null,
    cancelledAt: status === 'CANCELLED' ? '2025-06-01T00:00:00.000Z' : null,
    cancellationReason: status === 'CANCELLED' ? 'Moved away' : null,
    createdAt: '2025-01-01T00:00:00.000Z',
  }
}

function coverageFetch(options?: { fail?: boolean }) {
  return (url: string) => {
    if (url.includes('/cancel') || url.includes('/reinstate')) {
      if (options?.fail) {
        return jsonResponse({ error: { code: 'X', message: 'Coverage update failed' } }, 500)
      }
      return jsonResponse(makeCoverage('CANCELLED'))
    }
    return undefined
  }
}

describe('PolicyAdminPanel', () => {
  it('cancels an active policy with reason validation', async () => {
    stubFetch(coverageFetch())
    renderWithProviders(<PolicyAdminPanel coverage={makeCoverage('ACTIVE')} />)

    fireEvent.click(screen.getByRole('button', { name: 'Cancel policy' }))
    const reason = screen.getByLabelText(/Cancellation reason/)

    // over-long reason shows a validation error, then clears on edit
    fireEvent.change(reason, { target: { value: 'x'.repeat(501) } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm cancellation' }))
    expect(await screen.findByText(/500 characters/)).toBeTruthy()
    fireEvent.change(reason, { target: { value: 'No longer needed' } })
    await waitFor(() =>
      expect(screen.queryByText(/500 characters/)).toBeNull(),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Confirm cancellation' }))
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/coverage/cov_1/cancel'),
        expect.objectContaining({ method: 'POST' }),
      ),
    )
    await screen.findByText('Policy cancelled.')
  })

  it('surfaces cancel API errors', async () => {
    stubFetch(coverageFetch({ fail: true }))
    renderWithProviders(<PolicyAdminPanel coverage={makeCoverage('ACTIVE')} />)

    fireEvent.click(screen.getByRole('button', { name: 'Cancel policy' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm cancellation' }))
    expect(await screen.findByText('Coverage update failed')).toBeTruthy()
  })

  it('reinstates a cancelled policy and handles errors and back navigation', async () => {
    stubFetch((url: string) => {
      if (url.includes('/reinstate')) {
        return jsonResponse(
          { error: { code: 'X', message: 'Reinstate failed' } },
          500,
        )
      }
      return coverageFetch()(url)
    })
    renderWithProviders(<PolicyAdminPanel coverage={makeCoverage('CANCELLED')} />)

    expect(screen.getByText(/Cancelled on/)).toBeTruthy()
    expect(screen.getByText(/Moved away/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Reinstate policy' }))
    const reason = screen.getByLabelText(/Reinstatement reason/)
    fireEvent.change(reason, { target: { value: 'x'.repeat(501) } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm reinstatement' }))
    expect(await screen.findByText(/500 characters/)).toBeTruthy()
    fireEvent.change(reason, { target: { value: 'Back in area' } })
    await waitFor(() => expect(screen.queryByText(/500 characters/)).toBeNull())

    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    fireEvent.click(screen.getByRole('button', { name: 'Reinstate policy' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm reinstatement' }))
    expect(await screen.findByText('Reinstate failed')).toBeTruthy()
  })
})
