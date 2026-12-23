import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { UnderwritingCase } from '@ehim/contracts'
import { CaseDetail } from '@/features/underwriting/CaseDetail'
import {
  decideUnderwritingCase,
  startUnderwritingReview,
} from '@/features/underwriting/api'
import { renderWithProviders, setRole, chooseMuiSelect } from './helpers'

vi.mock('@/features/underwriting/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/underwriting/api')>()
  return {
    ...actual,
    startUnderwritingReview: vi.fn(),
    decideUnderwritingCase: vi.fn(),
  }
})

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

function renderDetail(underwritingCase: UnderwritingCase, canAct = true) {
  setRole('UNDERWRITER')
  const onUpdated = vi.fn()
  renderWithProviders(
    <CaseDetail
      underwritingCase={underwritingCase}
      canAct={canAct}
      subject="usr_uw"
      memberNameById={new Map([['mem_1', 'Directory Member']])}
      productNameById={new Map([['prod_1', 'Directory Product']])}
      userNameById={new Map([['usr_uw', 'Underwriter User']])}
      onUpdated={onUpdated}
    />,
  )
  return { onUpdated }
}

describe('CaseDetail', () => {
  it('starts a pending review and notifies the parent', async () => {
    const next = makeCase({ status: 'UNDER_REVIEW' })
    vi.mocked(startUnderwritingReview).mockResolvedValue(next)
    const { onUpdated } = renderDetail(makeCase())

    expect(await screen.findByText('Case — Test Member')).toBeTruthy()
    expect(screen.getByText(/by Applicant Name/)).toBeTruthy()
    expect(screen.getByText(/Underwriter User/)).toBeTruthy()
    expect(screen.getByText(/Test Member — SELF, age 35/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Start review' }))
    await waitFor(() => expect(startUnderwritingReview).toHaveBeenCalledWith('uwc_1'))
    await waitFor(() => expect(onUpdated).toHaveBeenCalledWith(next))
    await screen.findByText('Review started.')
  })

  it('records an underwriting decision through the dialog', async () => {
    const next = makeCase({
      status: 'DECLINED',
      rationale: 'Pre-existing condition',
      decidedBy: 'usr_uw',
      decidedByName: 'Underwriter User',
      decidedAt: '2025-05-03T00:00:00.000Z',
    })
    vi.mocked(decideUnderwritingCase).mockResolvedValue(next)
    const { onUpdated } = renderDetail(makeCase({ status: 'UNDER_REVIEW' }))

    fireEvent.click(await screen.findByRole('button', { name: 'Record decision' }))
    const dialog = await screen.findByRole('dialog')

    await chooseMuiSelect('Decision', 'DECLINED')
    fireEvent.change(within(dialog).getByLabelText(/^Rationale/), {
      target: { value: 'Pre-existing condition' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Record decision' }))

    await waitFor(() =>
      expect(decideUnderwritingCase).toHaveBeenCalledWith('uwc_1', {
        decision: 'DECLINED',
        rationale: 'Pre-existing condition',
      }),
    )
    await waitFor(() => expect(onUpdated).toHaveBeenCalledWith(next))
    await screen.findByText('Decision recorded.')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('shows a toast when starting review fails', async () => {
    vi.mocked(startUnderwritingReview).mockRejectedValueOnce(new Error('start boom'))
    renderDetail(makeCase())

    fireEvent.click(await screen.findByRole('button', { name: 'Start review' }))
    expect(await screen.findByText('start boom')).toBeTruthy()
  })

  it('shows a toast when the decision fails and closes the dialog via cancel', async () => {
    vi.mocked(decideUnderwritingCase).mockRejectedValueOnce(new Error('decision boom'))
    renderDetail(makeCase({ status: 'UNDER_REVIEW' }))

    fireEvent.click(await screen.findByRole('button', { name: 'Record decision' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(/^Rationale/), {
      target: { value: 'Decline reason' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Record decision' }))
    expect(await screen.findByText('decision boom')).toBeTruthy()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('closes the decision dialog on Escape', async () => {
    renderDetail(makeCase({ status: 'UNDER_REVIEW' }))

    fireEvent.click(await screen.findByRole('button', { name: 'Record decision' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.keyDown(dialog, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('shows decision details and hides actions for decided cases', async () => {
    renderDetail(
      makeCase({
        status: 'APPROVED',
        rationale: 'Looks good',
        decidedBy: 'usr_other',
        decidedAt: '2025-05-03T00:00:00.000Z',
      }),
      false,
    )

    expect(await screen.findByText(/Rationale: Looks good/)).toBeTruthy()
    expect(screen.getByText(/Decided by usr_other/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Record decision' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Start review' })).toBeNull()
  })

  it('falls back to directory names and applicant labelling in history', async () => {
    renderDetail(
      makeCase({
        agentId: 'agt_1',
        agentName: 'Agent One',
        memberName: null,
        productName: null,
        statusHistory: [
          {
            status: 'PENDING',
            changedAt: '2025-05-01T00:00:00.000Z',
            changedBy: 'usr_applicant',
            changedByName: null,
            note: null,
          },
          {
            status: 'UNDER_REVIEW',
            changedAt: '2025-05-02T00:00:00.000Z',
            changedBy: 'usr_uw',
            changedByName: null,
            note: 'Picked up',
          },
        ],
      }),
    )

    expect(await screen.findByText('Case — Directory Member')).toBeTruthy()
    expect(screen.getByText('Agent: Agent One')).toBeTruthy()
    expect(screen.getByText('Product: Directory Product')).toBeTruthy()
    expect(screen.getByText(/by usr_applicant/)).toBeTruthy()
    expect(screen.getByText(/by Underwriter User — Picked up/)).toBeTruthy()
  })
})
