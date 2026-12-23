import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ReviewQueuePanel } from '@/features/claims/ReviewQueuePanel'
import {
  adjudicateClaim,
  adjudicateReviewQueue,
  decideClaim,
  decidePriorAuthorization,
  fetchReviewQueue,
  startClaimReview,
  startPriorAuthorizationReview,
} from '@/features/claims/api'
import { renderWithProviders, setRole } from './helpers'

const priorAuth = {
  id: 'pa_1',
  reference: 'PA-1001',
  memberId: 'mem_1',
  coverageId: 'cov_1',
  productId: 'prod_1',
  productName: 'Gold Health',
  providerId: 'prov_2',
  providerName: 'City Clinic',
  coveredMember: { memberRef: 'mem_1', fullName: 'Test Member', relationship: 'SELF' },
  status: 'SUBMITTED',
  procedureCode: 'PROC-1',
  procedureDescription: 'MRI scan',
  requestedAmountPaise: 50000,
  serviceDate: '2025-06-10',
  createdAt: '2025-06-01T00:00:00.000Z',
  updatedAt: '2025-06-01T00:00:00.000Z',
}

const claim = {
  id: 'clm_1',
  reference: 'CLM-2001',
  memberId: 'mem_1',
  coverageId: 'cov_1',
  productId: 'prod_1',
  productName: 'Gold Health',
  providerId: 'prov_2',
  providerName: 'City Clinic',
  coveredMember: { memberRef: 'mem_1', fullName: 'Test Member', relationship: 'SELF' },
  status: 'UNDER_REVIEW',
  decisionSource: 'MANUAL',
  autoAdjudication: {
    outcome: 'ESCALATED',
    applied: false,
    reasons: ['High amount'],
    decidedAt: '2025-06-02T00:00:00.000Z',
    engine: 'rules-v2',
    engineVersion: 3,
    aiAssessment: {
      recommendation: 'REVIEW',
      confidence: 88,
      summary: 'Possible duplicate billing',
    },
  },
  signals: [
    { id: 'sig_1', type: 'HIGH_AMOUNT', status: 'OPEN', detail: 'Amount above threshold', createdAt: '2025-06-01T00:00:00.000Z' },
  ],
  procedureCodes: ['PROC-1'],
  claimedAmountPaise: 120000,
  approvedAmountPaise: null,
  payableAmountPaise: null,
  deductiblePaise: 0,
  copayPaise: 0,
  serviceDateFrom: '2025-06-05',
  serviceDateTo: '2025-06-07',
  createdAt: '2025-06-01T00:00:00.000Z',
  updatedAt: '2025-06-02T00:00:00.000Z',
}

const adjudicationResult = {
  outcome: 'APPROVED',
  applied: true,
  reasons: ['Within sum insured'],
  decidedAt: '2025-06-03T00:00:00.000Z',
}

vi.mock('@/features/claims/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/claims/api')>()
  return {
    ...actual,
    fetchReviewQueue: vi.fn(async () => ({ priorAuthorizations: [priorAuth], claims: [claim] })),
    startPriorAuthorizationReview: vi.fn(async () => ({ ...priorAuth, status: 'UNDER_REVIEW' })),
    decidePriorAuthorization: vi.fn(async () => priorAuth),
    startClaimReview: vi.fn(async () => claim),
    adjudicateClaim: vi.fn(async () => adjudicationResult),
    adjudicateReviewQueue: vi.fn(async () => [claim]),
    decideClaim: vi.fn(async () => claim),
  }
})

function renderPanel() {
  setRole('CLAIMS_ANALYST')
  return renderWithProviders(<ReviewQueuePanel onChanged={() => {}} />)
}

describe('ReviewQueuePanel', () => {
  it('renders PA and claim items with adjudication details', async () => {
    renderPanel()
    expect(await screen.findByText('PA-1001')).toBeTruthy()
    expect(screen.getByText('CLM-2001')).toBeTruthy()
    expect(screen.getByText(/Auto-adjudication ESCALATED/)).toBeTruthy()
    expect(screen.getByText(/AI assist \(88%\)/)).toBeTruthy()
  })

  it('starts review on a PA', async () => {
    renderPanel()
    await screen.findByText('PA-1001')
    fireEvent.click(screen.getByRole('button', { name: 'Start review' }))
    await waitFor(() => expect(startPriorAuthorizationReview).toHaveBeenCalledWith('pa_1'))
  })

  it('auto-adjudicates a claim and shows preview', async () => {
    renderPanel()
    await screen.findByText('CLM-2001')
    // claim is UNDER_REVIEW -> adjudicable
    fireEvent.click(screen.getByRole('button', { name: 'Auto-adjudicate' }))
    await waitFor(() => expect(adjudicateClaim).toHaveBeenCalledWith('clm_1'))
    expect(await screen.findByText(/Outcome APPROVED/)).toBeTruthy()
  })

  it('runs the queue sweep', async () => {
    renderPanel()
    await screen.findByText('CLM-2001')
    fireEvent.click(screen.getByRole('button', { name: 'Auto-adjudicate queue' }))
    await waitFor(() => expect(adjudicateReviewQueue).toHaveBeenCalled())
  })

  it('records a PA decision via the decision form', async () => {
    vi.mocked(fetchReviewQueue).mockResolvedValueOnce({
      priorAuthorizations: [{ ...priorAuth, status: 'UNDER_REVIEW' }],
      claims: [],
    } as never)
    renderPanel()
    await screen.findByText('PA-1001')
    fireEvent.click(screen.getByRole('button', { name: 'Decide' }))
    fireEvent.change(screen.getByLabelText(/Decision rationale/), { target: { value: 'Approved after review' } })
    fireEvent.click(screen.getByRole('button', { name: 'Record decision' }))
    await waitFor(() =>
      expect(decidePriorAuthorization).toHaveBeenCalledWith(
        'pa_1',
        expect.objectContaining({ decision: 'APPROVED', rationale: 'Approved after review' }),
      ),
    )
  })

  it('records a claim decision with approved amount', async () => {
    vi.mocked(fetchReviewQueue).mockResolvedValueOnce({ priorAuthorizations: [], claims: [claim] } as never)
    renderPanel()
    await screen.findByText('CLM-2001')
    fireEvent.click(screen.getByRole('button', { name: 'Decide' }))
    fireEvent.change(screen.getByLabelText(/Approved amount/), { target: { value: '1000' } })
    fireEvent.change(screen.getByLabelText(/Decision rationale/), { target: { value: 'Partial approval granted' } })
    fireEvent.click(screen.getByRole('button', { name: 'Record decision' }))
    await waitFor(() =>
      expect(decideClaim).toHaveBeenCalledWith(
        'clm_1',
        expect.objectContaining({ approvedAmountPaise: 100000, rationale: 'Partial approval granted' }),
      ),
    )
  })

  it('shows validation error for short rationale', async () => {
    vi.mocked(fetchReviewQueue).mockResolvedValueOnce({ priorAuthorizations: [], claims: [claim] } as never)
    renderPanel()
    await screen.findByText('CLM-2001')
    fireEvent.click(screen.getByRole('button', { name: 'Decide' }))
    fireEvent.change(screen.getByLabelText(/Decision rationale/), { target: { value: 'no' } })
    fireEvent.click(screen.getByRole('button', { name: 'Record decision' }))
    expect(await screen.findByText(/at least 3 characters/)).toBeTruthy()
    expect(decideClaim).not.toHaveBeenCalled()
  })

  it('shows toast errors when queue mutations fail', async () => {
    vi.mocked(startPriorAuthorizationReview).mockRejectedValueOnce(new Error('start failed'))
    vi.mocked(adjudicateClaim).mockRejectedValueOnce(new Error('adj failed'))
    vi.mocked(adjudicateReviewQueue).mockRejectedValueOnce(new Error('sweep failed'))
    vi.mocked(decideClaim).mockRejectedValueOnce(new Error('decision failed'))
    renderPanel()
    await screen.findByText('PA-1001')

    fireEvent.click(screen.getByRole('button', { name: 'Start review' }))
    expect(await screen.findByText('start failed')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Auto-adjudicate' }))
    expect(await screen.findByText('adj failed')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Auto-adjudicate queue' }))
    expect(await screen.findByText('sweep failed')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Decide' }))
    fireEvent.change(screen.getByLabelText(/Decision rationale/), {
      target: { value: 'Long enough rationale' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Record decision' }))
    expect(await screen.findByText('decision failed')).toBeTruthy()
  })

  it('shows pending labels for decision, adjudication, and sweep mutations', async () => {
    vi.mocked(decideClaim).mockImplementationOnce(() => new Promise(() => {}))
    vi.mocked(adjudicateClaim).mockImplementationOnce(() => new Promise(() => {}))
    vi.mocked(adjudicateReviewQueue).mockImplementationOnce(() => new Promise(() => {}))
    renderPanel()
    await screen.findByText('CLM-2001')

    fireEvent.click(screen.getByRole('button', { name: 'Auto-adjudicate queue' }))
    expect(await screen.findByRole('button', { name: 'Adjudicating…' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Auto-adjudicate' }))
    expect(await screen.findByRole('button', { name: 'Running…' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Decide' }))
    fireEvent.change(screen.getByLabelText(/Decision rationale/), {
      target: { value: 'Valid rationale' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Record decision' }))
    expect(await screen.findByRole('button', { name: 'Recording…' })).toBeTruthy()
  })

  it('covers sweep result variants, missing amount, and non-escalated chip', async () => {
    const approvedAdj = {
      ...claim,
      autoAdjudication: { ...claim.autoAdjudication, outcome: 'APPROVED' },
    }
    vi.mocked(fetchReviewQueue).mockResolvedValueOnce({
      priorAuthorizations: [{ ...priorAuth, requestedAmountPaise: null }],
      claims: [approvedAdj],
    } as never)
    renderPanel()
    await screen.findByText('PA-1001')
    expect(screen.getByText(/requested —/)).toBeTruthy()
    expect(screen.getByText(/Auto-adjudication APPROVED/)).toBeTruthy()

    vi.mocked(adjudicateReviewQueue).mockResolvedValueOnce([
      { ...claim, id: 'clm_a' },
      { ...claim, id: 'clm_b' },
    ] as never)
    fireEvent.click(screen.getByRole('button', { name: 'Auto-adjudicate queue' }))
    expect(await screen.findByText('Auto-adjudication decided 2 claims.')).toBeTruthy()

    vi.mocked(adjudicateReviewQueue).mockResolvedValueOnce([] as never)
    fireEvent.click(screen.getByRole('button', { name: 'Auto-adjudicate queue' }))
    expect(
      await screen.findByText('Auto-adjudication ran — no claims were decided.'),
    ).toBeTruthy()
  })

  it('shows empty state when queue is clear', async () => {
    vi.mocked(fetchReviewQueue).mockResolvedValueOnce({ priorAuthorizations: [], claims: [] })
    renderPanel()
    expect(await screen.findByText('Queue clear')).toBeTruthy()
  })

  it('shows error alert when queue fetch fails', async () => {
    vi.mocked(fetchReviewQueue).mockRejectedValueOnce(new Error('queue down'))
    renderPanel()
    expect(await screen.findByText('queue down')).toBeTruthy()
  })

  it('starts review on a RECEIVED claim (adjudicable + awaiting)', async () => {
    const received = { ...claim, status: 'RECEIVED', autoAdjudication: null, signals: [] }
    vi.mocked(fetchReviewQueue).mockResolvedValueOnce({ priorAuthorizations: [], claims: [received] } as never)
    renderPanel()
    await screen.findByText('CLM-2001')
    fireEvent.click(screen.getByRole('button', { name: 'Start review' }))
    await waitFor(() => expect(startClaimReview).toHaveBeenCalledWith('clm_1'))
    fireEvent.click(screen.getByRole('button', { name: 'Auto-adjudicate' }))
    await waitFor(() => expect(adjudicateClaim).toHaveBeenCalledWith('clm_1'))
  })
})
