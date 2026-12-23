import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Investigation } from '@ehim/contracts'
import { InvestigationDetail } from '@/features/investigations/InvestigationDetail'
import {
  addInvestigationFinding,
  closeInvestigation,
  setInvestigationRecommendation,
  startInvestigation,
} from '@/features/investigations/api'
import { renderWithProviders, setRole, chooseMuiSelect } from './helpers'

vi.mock('@/features/investigations/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/investigations/api')>()
  return {
    ...actual,
    addInvestigationFinding: vi.fn(async () => ({})),
    closeInvestigation: vi.fn(async () => ({})),
    setInvestigationRecommendation: vi.fn(async () => ({})),
    startInvestigation: vi.fn(async () => ({})),
  }
})

const baseInvestigation = {
  id: 'inv_1',
  reference: 'INV-1',
  status: 'IN_PROGRESS',
  subjectType: 'CLAIM',
  subjectId: 'clm_1',
  memberId: 'mem_1',
  providerId: 'prov_1',
  assignedTo: 'usr_analyst',
  findings: [
    {
      id: 'fnd_1',
      note: 'Duplicate billing suspected',
      signalId: 'sig_1',
      signalDisposition: 'ACKNOWLEDGED',
      authorId: 'usr_analyst',
      createdAt: '2025-06-02T00:00:00.000Z',
    },
  ],
  recommendation: 'ESCALATE',
  recommendationNote: 'Escalate to SIU',
  outcome: null,
  statusHistory: [
    { status: 'OPEN', changedBy: 'usr_1', changedAt: '2025-06-01T00:00:00.000Z', note: null },
    { status: 'IN_PROGRESS', changedBy: 'usr_analyst', changedAt: '2025-06-02T00:00:00.000Z', note: 'Started' },
  ],
  createdBy: 'usr_1',
  createdAt: '2025-06-01T00:00:00.000Z',
  updatedAt: '2025-06-02T00:00:00.000Z',
} as unknown as Investigation

const signals = [
  { id: 'sig_1', type: 'HIGH_AMOUNT', status: 'OPEN', confidence: 0.9, detail: 'x', createdAt: '2025-06-01T00:00:00.000Z' },
  { id: 'sig_2', type: 'DUPLICATE', status: 'OPEN', confidence: 0.5, detail: 'y', createdAt: '2025-06-01T00:00:00.000Z' },
] as never[]

function renderDetail(inv: Investigation, props?: Partial<Parameters<typeof InvestigationDetail>[0]>) {
  setRole('CLAIMS_ANALYST')
  return renderWithProviders(
    <InvestigationDetail
      investigation={inv}
      memberName="Test Member"
      subjectLabel="CLM-2001"
      providerName="City Clinic"
      viewerSubject="usr_analyst"
      userNameById={new Map([['usr_analyst', 'Analyst User']])}
      subjectSignals={signals}
      canAct
      onUpdated={() => {}}
      {...props}
    />,
  )
}

describe('InvestigationDetail extended', () => {
  it('renders findings, recommendation, history and signal-linked finding', async () => {
    renderDetail(baseInvestigation)
    expect(await screen.findByText('INV-1')).toBeTruthy()
    expect(screen.getByText('Duplicate billing suspected')).toBeTruthy()
    expect(screen.getByText(/signal sig_1 \(ACKNOWLEDGED\)/)).toBeTruthy()
    expect(screen.getByText(/Recommendation: ESCALATE — Escalate to SIU/)).toBeTruthy()
    expect((await screen.findAllByText(/Analyst User/)).length).toBeGreaterThan(0)

    // add finding linked to a signal with disposition
    fireEvent.change(screen.getByLabelText('New finding note'), { target: { value: 'Confirmed duplicate' } })
    await chooseMuiSelect('Signal (optional)', /DUPLICATE/)
    await chooseMuiSelect('Signal disposition', 'DISMISSED')
    fireEvent.click(screen.getByRole('button', { name: 'Add finding' }))
    await waitFor(() =>
      expect(addInvestigationFinding).toHaveBeenCalledWith('inv_1', {
        note: 'Confirmed duplicate',
        signalId: 'sig_2',
        signalDisposition: 'DISMISSED',
      }),
    )
  })

  it('validates finding note minimum length', async () => {
    renderDetail(baseInvestigation)
    await screen.findByText('INV-1')
    fireEvent.change(screen.getByLabelText('New finding note'), { target: { value: 'x' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add finding' }))
    expect(await screen.findByText(/at least 3 characters/)).toBeTruthy()
    expect(addInvestigationFinding).not.toHaveBeenCalled()
  })

  it('surfaces a signalId validation error and clears it on change', async () => {
    const longIdSignals = [
      { id: 's'.repeat(101), type: 'HIGH_AMOUNT', status: 'OPEN', confidence: 0.9, detail: 'x', createdAt: '2025-06-01T00:00:00.000Z' },
      { id: 'sig_2', type: 'DUPLICATE', status: 'OPEN', confidence: 0.5, detail: 'y', createdAt: '2025-06-01T00:00:00.000Z' },
    ] as never[]
    renderDetail(baseInvestigation, { subjectSignals: longIdSignals })
    await screen.findByText('INV-1')
    fireEvent.change(screen.getByLabelText('New finding note'), { target: { value: 'Valid note' } })
    await chooseMuiSelect('Signal (optional)', /HIGH_AMOUNT/)
    fireEvent.click(screen.getByRole('button', { name: 'Add finding' }))
    await waitFor(() => expect(vi.mocked(addInvestigationFinding)).not.toHaveBeenCalled())

    // Changing the select runs the fieldErrors.signalId clear branch.
    await chooseMuiSelect('Signal (optional)', /DUPLICATE/)
    fireEvent.click(screen.getByRole('button', { name: 'Add finding' }))
    await waitFor(() =>
      expect(vi.mocked(addInvestigationFinding)).toHaveBeenCalledWith(
        'inv_1',
        expect.objectContaining({ signalId: 'sig_2' }),
      ),
    )
  })

  it('sets recommendation with note and different recommendation', async () => {
    renderDetail(baseInvestigation)
    await screen.findByText('INV-1')
    await chooseMuiSelect('Recommendation', 'CLEARED')
    fireEvent.change(screen.getByLabelText('Recommendation note (optional)'), { target: { value: 'All clear now' } })
    fireEvent.click(screen.getByRole('button', { name: 'Set recommendation' }))
    await waitFor(() =>
      expect(setInvestigationRecommendation).toHaveBeenCalledWith('inv_1', {
        recommendation: 'CLEARED',
        note: 'All clear now',
      }),
    )
  })

  it('closes with outcome and note', async () => {
    renderDetail(baseInvestigation)
    await screen.findByText('INV-1')
    await chooseMuiSelect('Outcome', 'INCONCLUSIVE')
    fireEvent.change(screen.getByLabelText('Close note (optional)'), { target: { value: 'Insufficient evidence' } })
    fireEvent.click(screen.getByRole('button', { name: 'Close investigation' }))
    await waitFor(() =>
      expect(closeInvestigation).toHaveBeenCalledWith('inv_1', {
        outcome: 'INCONCLUSIVE',
        note: 'Insufficient evidence',
      }),
    )
  })

  it('renders closed state without action controls', async () => {
    const closed = {
      ...baseInvestigation,
      status: 'CLOSED',
      outcome: 'CLEARED',
      recommendation: 'CLEARED',
    } as unknown as Investigation
    renderDetail(closed)
    expect(await screen.findByText(/closed with outcome CLEARED/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Add finding' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Close investigation' })).toBeNull()
  })

  it('embedded mode renders chips and detail without card', async () => {
    renderDetail(baseInvestigation, { embedded: true, canAct: false })
    expect(await screen.findByText('Duplicate billing suspected')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Add finding' })).toBeNull()
  })

  it('validates note lengths and clears errors while editing', async () => {
    renderDetail(baseInvestigation)
    await screen.findByText('INV-1')

    // finding note: too short -> error, then edit clears it
    fireEvent.change(screen.getByLabelText('New finding note'), { target: { value: 'x' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add finding' }))
    expect(await screen.findByText(/at least 3 characters/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('New finding note'), { target: { value: 'xy' } })
    await waitFor(() =>
      expect(screen.queryByText(/at least 3 characters/)).toBeNull(),
    )

    // recommendation note: over 500 chars -> error, then edit clears it
    fireEvent.change(screen.getByLabelText('Recommendation note (optional)'), {
      target: { value: 'r'.repeat(501) },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Set recommendation' }))
    expect(await screen.findByText('Note must be 500 characters or fewer')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Recommendation note (optional)'), {
      target: { value: 'short' },
    })
    await waitFor(() =>
      expect(screen.queryByText('Note must be 500 characters or fewer')).toBeNull(),
    )

    // close note: over 500 chars -> error, then edit clears it
    fireEvent.change(screen.getByLabelText('Close note (optional)'), {
      target: { value: 'c'.repeat(501) },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Close investigation' }))
    expect(await screen.findAllByText('Note must be 500 characters or fewer')).not.toHaveLength(0)
    fireEvent.change(screen.getByLabelText('Close note (optional)'), {
      target: { value: 'short' },
    })
    await waitFor(() =>
      expect(screen.queryByText('Note must be 500 characters or fewer')).toBeNull(),
    )
  })

  it('surfaces mutation errors', async () => {
    vi.mocked(addInvestigationFinding).mockRejectedValueOnce(new Error('Finding rejected'))
    renderDetail(baseInvestigation)
    await screen.findByText('INV-1')
    fireEvent.change(screen.getByLabelText('New finding note'), {
      target: { value: 'Valid note' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add finding' }))
    expect(await screen.findByText('Finding rejected')).toBeTruthy()
  })

  it('renders with unresolved labels and optional notes omitted', async () => {
    const sparse = {
      ...baseInvestigation,
      findings: [
        {
          ...baseInvestigation.findings[0],
          signalDisposition: null,
        },
      ],
    } as unknown as Investigation
    renderDetail(sparse, {
      memberName: undefined,
      subjectLabel: undefined,
      providerName: undefined,
      subjectSignals: undefined,
    })
    expect(await screen.findByText('INV-1')).toBeTruthy()
    expect(screen.getByText(/signal sig_1/)).toBeTruthy()
    expect(screen.queryByText(/\(ACKNOWLEDGED\)/)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Set recommendation' }))
    await waitFor(() =>
      expect(setInvestigationRecommendation).toHaveBeenCalledWith('inv_1', {
        recommendation: 'NONE',
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Close investigation' }))
    await waitFor(() =>
      expect(closeInvestigation).toHaveBeenCalledWith('inv_1', { outcome: 'CLEARED' }),
    )
  })

  it('OPEN status shows start button; empty findings state', async () => {
    const openInv = {
      ...baseInvestigation,
      status: 'OPEN',
      findings: [],
      assignedTo: null,
      providerId: null,
    } as unknown as Investigation
    renderDetail(openInv)
    expect(await screen.findByText('No findings recorded yet.')).toBeTruthy()
    expect(screen.getByText(/unassigned/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Start investigation' }))
    await waitFor(() => expect(startInvestigation).toHaveBeenCalledWith('inv_1'))
  })
})
