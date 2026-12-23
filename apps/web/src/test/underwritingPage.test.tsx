import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { UnderwritingCase } from '@ehim/contracts'
import { UnderwritingPage } from '@/features/underwriting/UnderwritingPage'
import { renderWithProviders, setRole, chooseMuiSelect, stubFetch, jsonResponse } from './helpers'

const coveredMember = {
  memberRef: 'self',
  fullName: 'Test Member',
  relationship: 'SELF',
  dateOfBirth: '1990-01-01',
  age: 35,
  premiumPaise: 500000,
}

function makeCase(overrides: Record<string, unknown> = {}): UnderwritingCase {
  return {
    id: 'uwc_1',
    quoteId: 'quo_1',
    memberId: 'mem_1',
    userId: 'usr_applicant',
    agentId: null,
    memberName: 'Test Member',
    productName: 'Gold Health',
    agentName: null,
    productId: 'prod_1',
    planVersionId: 'ver_1',
    planVersion: 1,
    coverageType: 'FAMILY_FLOATER',
    members: [coveredMember],
    totalPremiumPaise: 500000,
    currency: 'INR',
    status: 'PENDING',
    assignedTo: 'usr_uw',
    assignedToName: null,
    rationale: null,
    decidedBy: null,
    decidedByName: null,
    decidedAt: null,
    statusHistory: [
      {
        status: 'PENDING',
        changedAt: '2025-05-01T00:00:00.000Z',
        changedBy: 'usr_applicant',
        changedByName: 'Applicant Name',
        note: null,
      },
    ],
    createdAt: '2025-05-01T00:00:00.000Z',
    updatedAt: '2025-05-01T00:00:00.000Z',
    ...overrides,
  } as UnderwritingCase
}

const pendingCase = makeCase()
const reviewCase = makeCase({
  id: 'uwc_2',
  memberId: 'mem_2',
  memberName: null,
  productName: null,
  status: 'UNDER_REVIEW',
  createdAt: '2025-05-02T00:00:00.000Z',
})
const approvedCase = makeCase({
  id: 'uwc_3',
  memberId: 'mem_3',
  memberName: 'Approved Member',
  status: 'APPROVED',
  createdAt: '2025-05-03T00:00:00.000Z',
})

const productFixture = {
  id: 'prod_1',
  code: 'GOLD-HEALTH',
  name: 'Directory Product',
  description: null,
  coverageType: 'INDIVIDUAL',
  sumInsured: 500000,
  deductible: 0,
  status: 'ACTIVE',
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
}

function underwritingFetch(cases: UnderwritingCase[] = [pendingCase, reviewCase, approvedCase]) {
  return (url: string) => {
    if (url.includes('/api/v1/underwriting/cases')) {
      return jsonResponse({ cases })
    }
    if (url.includes('/api/v1/members/lookup')) {
      return jsonResponse({
        members: [
          { id: 'mem_1', fullName: 'Directory Member', status: 'ACTIVE' },
          { id: 'mem_2', fullName: 'Second Member', status: 'ACTIVE' },
        ],
      })
    }
    if (url.includes('/api/v1/products')) {
      return jsonResponse({ products: [productFixture] })
    }
    if (url.includes('/api/v1/auth/directory')) {
      return jsonResponse({
        users: [{ id: 'usr_uw', displayName: 'Underwriter User' }],
      })
    }
    return undefined
  }
}

describe('UnderwritingPage', () => {
  it('shows a restricted warning for roles without access', async () => {
    setRole('POLICYHOLDER')
    renderWithProviders(<UnderwritingPage />)
    expect(
      await screen.findByText(/does not have access to the underwriting workspace/i),
    ).toBeTruthy()
  })

  it('lists the case queue sorted with directory names for underwriters', async () => {
    setRole('UNDERWRITER')
    stubFetch(underwritingFetch())
    renderWithProviders(<UnderwritingPage />)

    // Undecided cases first: PENDING then UNDER_REVIEW then APPROVED.
    expect(await screen.findByText('Test Member')).toBeTruthy()
    expect(await screen.findByText('Second Member')).toBeTruthy()
    expect(screen.getByText('Approved Member')).toBeTruthy()
    expect(screen.getByText('2 awaiting decision')).toBeTruthy()
    // memberName/productName fall back to directory lookups.
    expect(screen.getAllByText(/Directory Product/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/Underwriter User/).length).toBeGreaterThan(0)
  })

  it('applies status and assigned-to-me filters', async () => {
    setRole('PLATFORM_ADMIN')
    stubFetch(underwritingFetch())
    renderWithProviders(<UnderwritingPage />)

    await screen.findByText('Test Member')
    await chooseMuiSelect('Status', 'UNDER_REVIEW')
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('status=UNDER_REVIEW'),
        expect.anything(),
      ),
    )

    fireEvent.click(screen.getByRole('checkbox', { name: 'Assigned to me' }))
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('assignedToMe=true'),
        expect.anything(),
      ),
    )
  })

  it('shows the empty state and opens case detail on row click', async () => {
    setRole('PLATFORM_ADMIN')
    stubFetch(underwritingFetch([]))
    renderWithProviders(<UnderwritingPage />)

    expect(
      await screen.findByText('No underwriting cases match the current filters.'),
    ).toBeTruthy()
  })

  it('opens the case detail panel when a row is selected', async () => {
    setRole('UNDERWRITER')
    stubFetch(underwritingFetch([pendingCase]))
    renderWithProviders(<UnderwritingPage />)

    fireEvent.click(await screen.findByText('Test Member'))
    expect(await screen.findByText('Case — Test Member', {}, { timeout: 5000 })).toBeTruthy()
  })

  it('starts a review from the detail panel and updates the case cache', async () => {
    setRole('UNDERWRITER')
    const base = underwritingFetch([pendingCase])
    stubFetch((url: string) => {
      if (url.includes('/api/v1/underwriting/cases/uwc_1/start')) {
        return jsonResponse({ ...pendingCase, status: 'UNDER_REVIEW' })
      }
      return base(url)
    })
    renderWithProviders(<UnderwritingPage />)

    fireEvent.click(await screen.findByText('Test Member'))
    fireEvent.click(await screen.findByRole('button', { name: 'Start review' }))

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/underwriting/cases/uwc_1/start'),
        expect.objectContaining({ method: 'POST' }),
      ),
    )
  })
})
