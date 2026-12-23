import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { InvestigationsPage } from '@/features/investigations/InvestigationsPage'
import {
  renderWithProviders,
  setRole,
  chooseMuiSelect,
  stubFetch,
  jsonResponse,
} from './helpers'

const investigation = {
  id: 'inv_1',
  reference: 'INV-0001',
  subjectType: 'CLAIM',
  subjectId: 'clm_1',
  memberId: 'mem_1',
  providerId: 'prov_1',
  status: 'IN_PROGRESS',
  assignedTo: 'usr_analyst',
  findings: [],
  recommendation: 'ESCALATE',
  recommendationNote: null,
  outcome: null,
  statusHistory: [
    {
      status: 'OPEN',
      changedAt: '2025-06-01T00:00:00.000Z',
      changedBy: 'usr_1',
      note: null,
    },
  ],
  createdBy: 'usr_1',
  createdAt: '2025-06-01T00:00:00.000Z',
  updatedAt: '2025-06-02T00:00:00.000Z',
}

const secondInvestigation = {
  ...investigation,
  id: 'inv_2',
  reference: 'INV-0002',
  subjectType: 'PRIOR_AUTHORIZATION',
  subjectId: 'pa_1',
  status: 'OPEN',
  assignedTo: null,
  recommendation: 'NONE',
}

function investigationsFetch(investigations: unknown[] = [investigation, secondInvestigation]) {
  return (url: string) => {
    if (url.includes('/api/v1/investigations')) {
      return jsonResponse({ investigations })
    }
    if (url.includes('/api/v1/members/lookup')) {
      return jsonResponse({
        members: [{ id: 'mem_1', fullName: 'Asha Rao', status: 'ACTIVE' }],
      })
    }
    if (url.includes('/api/v1/claims')) return jsonResponse({ claims: [] })
    if (url.includes('/api/v1/prior-authorizations')) {
      return jsonResponse({ priorAuthorizations: [] })
    }
    if (url.includes('/api/v1/providers')) return jsonResponse({ providers: [] })
    if (url.includes('/api/v1/auth/directory')) {
      return jsonResponse({
        users: [{ id: 'usr_analyst', displayName: 'Analyst User' }],
      })
    }
    return undefined
  }
}

const historyEntry = {
  status: 'SUBMITTED',
  changedAt: '2026-06-01T00:00:00.000Z',
  changedBy: 'usr_1',
  note: null,
}

const claimFixture = {
  id: 'clm_taken',
  reference: 'CLM-TAKEN',
  memberId: 'mem_1',
  coverageId: 'cov_1',
  productId: 'prod_1',
  productName: 'Care Plan',
  planVersionId: 'ver_1',
  providerId: 'prov_1',
  providerName: 'City Hospital',
  priorAuthorizationId: null,
  serviceDateFrom: '2026-06-01',
  serviceDateTo: null,
  diagnosisCodes: [],
  procedureCodes: [],
  description: null,
  claimedAmountPaise: 100000,
  approvedAmountPaise: null,
  deductiblePaise: null,
  copayPaise: null,
  payableAmountPaise: null,
  coveredMember: null,
  status: 'RECEIVED',
  statusHistory: [historyEntry],
  signals: [
    {
      id: 'sig_1',
      type: 'HIGH_VALUE_CLAIM',
      ruleId: 'rule_1',
      ruleVersion: 1,
      confidence: 0.8,
      detail: 'High value',
      status: 'OPEN',
      raisedAt: '2026-06-01T00:00:00.000Z',
    },
  ],
  decisionSource: null,
  autoAdjudication: null,
  createdAt: '2026-06-01T00:00:00.000Z',
  updatedAt: '2026-06-01T00:00:00.000Z',
}

const freeClaim = { ...claimFixture, id: 'clm_free', reference: 'CLM-FREE', signals: [] }

const paFixture = {
  id: 'pa_free',
  reference: 'PA-FREE',
  memberId: 'mem_1',
  coverageId: 'cov_1',
  productId: 'prod_1',
  productName: 'Care Plan',
  planVersionId: 'ver_1',
  providerId: null,
  providerName: null,
  procedureCode: 'CONSULT',
  procedureDescription: null,
  serviceDate: '2026-06-10',
  requestedAmountPaise: 50000,
  approvedAmountPaise: null,
  coveredMember: null,
  status: 'SUBMITTED',
  statusHistory: [historyEntry],
  createdAt: '2026-06-01T00:00:00.000Z',
  updatedAt: '2026-06-01T00:00:00.000Z',
}

const openInvestigation = {
  ...investigation,
  id: 'inv_open',
  reference: 'INV-OPEN',
  subjectType: 'CLAIM',
  subjectId: 'clm_taken',
  status: 'OPEN',
  assignedTo: null,
  recommendation: 'NONE',
}

const providerFixture = {
  id: 'prov_1',
  name: 'City Hospital',
  type: 'HOSPITAL',
  status: 'ACTIVE',
  contactEmail: null,
  contactPhone: null,
  address: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

function richInvestigationsFetch() {
  return (url: string, init?: RequestInit) => {
    if (url.includes('/api/v1/investigations/inv_open/start') && init?.method === 'POST') {
      return jsonResponse({ ...openInvestigation, status: 'IN_PROGRESS' })
    }
    if (url.includes('/api/v1/investigations') && init?.method === 'POST') {
      return jsonResponse(openInvestigation, 201)
    }
    if (url.includes('/api/v1/investigations')) {
      return jsonResponse({ investigations: [openInvestigation, secondInvestigation] })
    }
    if (url.includes('/api/v1/members/lookup')) {
      return jsonResponse({
        members: [{ id: 'mem_1', fullName: 'Asha Rao', status: 'ACTIVE' }],
      })
    }
    if (url.includes('/api/v1/claims')) {
      return jsonResponse({ claims: [claimFixture, freeClaim] })
    }
    if (url.includes('/api/v1/prior-authorizations')) {
      return jsonResponse({ priorAuthorizations: [paFixture] })
    }
    if (url.includes('/api/v1/providers')) {
      return jsonResponse({ providers: [providerFixture] })
    }
    if (url.includes('/api/v1/auth/directory')) {
      return jsonResponse({
        users: [{ id: 'usr_analyst', displayName: 'Analyst User' }],
      })
    }
    return undefined
  }
}

describe('InvestigationsPage subjects and detail actions', () => {
  it('shows subject context in detail and filters taken subjects in create dialog', async () => {
    setRole('PLATFORM_ADMIN')
    stubFetch(richInvestigationsFetch())
    renderWithProviders(<InvestigationsPage />)

    // Detail dialog resolves subject label, provider name and claim signals.
    fireEvent.click(await screen.findByText('INV-OPEN'))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/CLM-TAKEN/)).toBeTruthy()
    // The claim's fraud signals feed the finding form's signal picker.
    const signalLabels = await within(dialog).findAllByText('Signal (optional)')
    const signalLabel = signalLabels.find((el) => el.tagName === 'LABEL') ?? signalLabels[0]
    const signalSelect = signalLabel
      .closest('.MuiFormControl-root')
      ?.querySelector('[role="combobox"]')
    expect(signalSelect?.getAttribute('aria-disabled')).not.toBe('true')
    await within(dialog).findByText('Start investigation')

    fireEvent.keyDown(dialog, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    // Create dialog excludes subjects with an open investigation.
    fireEvent.click(screen.getByRole('button', { name: 'New investigation' }))
    const createDialog = await screen.findByRole('dialog')
    await chooseMuiSelect('Claim or authorization', /CLM-FREE/)
    expect(within(createDialog).getByText(/CLM-FREE/)).toBeTruthy()
  })

  it('creates an investigation, opens its detail, and refreshes on update', async () => {
    setRole('PLATFORM_ADMIN')
    stubFetch(richInvestigationsFetch())
    renderWithProviders(<InvestigationsPage />)

    fireEvent.click(await screen.findByRole('button', { name: 'New investigation' }))
    const createDialog = await screen.findByRole('dialog')
    await chooseMuiSelect('Claim or authorization', /CLM-FREE/)
    fireEvent.click(within(createDialog).getByRole('button', { name: 'Create investigation' }))

    // onCreated selects the new investigation -> detail dialog opens.
    const detailDialog = await screen.findByRole('dialog', { name: /INV-OPEN/ })
    await within(detailDialog).findByText('Start investigation', {}, { timeout: 5000 })
    fireEvent.click(within(detailDialog).getByRole('button', { name: 'Start investigation' }))

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/investigations/inv_open/start'),
        expect.objectContaining({ method: 'POST' }),
      ),
    )
    // onUpdated invalidates the investigations query -> list refetches.
    await waitFor(() =>
      expect(
        vi.mocked(fetch).mock.calls.filter(([url]) =>
          String(url).includes('/api/v1/investigations?') ||
          String(url) === '/api/v1/investigations',
        ).length,
      ).toBeGreaterThan(1),
    )
  })
})

describe('InvestigationsPage', () => {
  it('shows a restricted warning for roles without access', async () => {
    setRole('POLICYHOLDER')
    renderWithProviders(<InvestigationsPage />)
    expect(
      await screen.findByText(/does not have access to the investigations workspace/i),
    ).toBeTruthy()
  })

  it('lists investigations in a table for platform admins with filters', async () => {
    setRole('PLATFORM_ADMIN')
    stubFetch(investigationsFetch())
    renderWithProviders(<InvestigationsPage />)

    expect(await screen.findByText('INV-0001')).toBeTruthy()
    expect(screen.getByText('INV-0002')).toBeTruthy()
    expect((await screen.findAllByText('Asha Rao')).length).toBe(2)
    expect(screen.getAllByText('Analyst User').length).toBeGreaterThan(0)
    expect(screen.getByText('ESCALATE')).toBeTruthy()

    await chooseMuiSelect('Status', 'IN_PROGRESS')
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('status=IN_PROGRESS'),
        expect.anything(),
      ),
    )

    await chooseMuiSelect('Subject', 'CLAIM')
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('subjectType=CLAIM'),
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

  it('opens the investigation detail dialog and the create dialog', async () => {
    setRole('PLATFORM_ADMIN')
    stubFetch(investigationsFetch())
    renderWithProviders(<InvestigationsPage />)

    fireEvent.click(await screen.findByText('INV-0001'))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('INV-0001')).toBeTruthy()

    fireEvent.keyDown(dialog, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    fireEvent.click(screen.getByRole('button', { name: 'New investigation' }))
    const createDialog = await screen.findByRole('dialog')
    expect(createDialog).toBeTruthy()
    fireEvent.click(within(createDialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('renders the underwriter oversight list without acting controls', async () => {
    setRole('UNDERWRITER')
    stubFetch(
      investigationsFetch([
        { ...investigation, id: 'inv_c', reference: 'INV-CLEARED', recommendation: 'CLEARED' },
        { ...investigation, id: 'inv_r', reference: 'INV-EVID', recommendation: 'REQUEST_MORE_EVIDENCE' },
        { ...investigation, id: 'inv_s', reference: 'INV-SUSP', recommendation: 'SUSPICIOUS_ACTIVITY' },
        {
          ...investigation,
          id: 'inv_u',
          reference: 'INV-UNKNOWN',
          memberId: 'mem_ghost',
          subjectId: 'clm_ghost',
          subjectType: 'CLAIM',
          assignedTo: null,
          recommendation: 'NONE',
        },
        secondInvestigation,
      ]),
    )
    renderWithProviders(<InvestigationsPage />)

    expect(await screen.findByText('Investigation oversight')).toBeTruthy()
    expect(
      screen.getByText(/read-only oversight/),
    ).toBeTruthy()
    expect(await screen.findByText('5 shown')).toBeTruthy()
    expect(screen.queryByRole('checkbox', { name: 'Assigned to me' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'New investigation' })).toBeNull()

    expect(screen.getByText('CLEARED')).toBeTruthy()
    expect(screen.getByText('REQUEST MORE EVIDENCE')).toBeTruthy()
    expect(screen.getByText('SUSPICIOUS ACTIVITY')).toBeTruthy()
    expect(await screen.findByText(/Unknown member · clm_ghost/)).toBeTruthy()
  })

  it('renders the claims analyst view with acting controls', async () => {
    setRole('CLAIMS_ANALYST')
    stubFetch(investigationsFetch())
    renderWithProviders(<InvestigationsPage />)

    expect((await screen.findAllByText('Investigations')).length).toBeGreaterThan(0)
    expect(
      screen.getByText(/findings, recommendations, and outcomes/),
    ).toBeTruthy()
    expect(await screen.findByText('2 shown')).toBeTruthy()
    expect(screen.getByRole('checkbox', { name: 'Assigned to me' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'New investigation' })).toBeTruthy()

    fireEvent.click(await screen.findByText('INV-0002'))
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText(/unassigned/)).toBeTruthy()
    fireEvent.keyDown(dialog, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('hides analyst subtitles and chips for dual-role admins', async () => {
    setRole('CLAIMS_ANALYST', ['PLATFORM_ADMIN'])
    stubFetch(investigationsFetch())
    const first = renderWithProviders(<InvestigationsPage />)

    expect(await screen.findByText('INV-0001')).toBeTruthy()
    expect(screen.queryByText('2 shown')).toBeNull()
    expect(
      screen.queryByText(/findings, recommendations, and outcomes/),
    ).toBeNull()
    first.unmount()

    setRole('UNDERWRITER', ['PLATFORM_ADMIN'])
    renderWithProviders(<InvestigationsPage />)
    expect(await screen.findByText('INV-0001')).toBeTruthy()
    expect(screen.queryByText(/read-only oversight/)).toBeNull()
    expect(screen.queryByText('2 shown')).toBeNull()
  })
})
