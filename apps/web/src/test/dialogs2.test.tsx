import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Investigation, PriorAuthorization } from '@ehim/contracts'
import { CreateInvestigationDialog } from '@/features/investigations/CreateInvestigationDialog'
import { createInvestigation } from '@/features/investigations/api'
import { ProductFormDialog } from '@/features/products/ProductFormDialog'
import { createProduct } from '@/features/products/api'
import { PriorAuthorizationForm } from '@/features/claims/PriorAuthorizationForm'
import { submitPriorAuthorization } from '@/features/claims/api'
import { chooseMuiSelect, renderWithProviders, setRole } from './helpers'

vi.mock('@/features/investigations/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/investigations/api')>()
  return { ...actual, createInvestigation: vi.fn() }
})

vi.mock('@/features/products/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/products/api')>()
  return { ...actual, createProduct: vi.fn() }
})

vi.mock('@/features/claims/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/claims/api')>()
  return { ...actual, submitPriorAuthorization: vi.fn() }
})

const paSummary = {
  coverageId: 'cov_1',
  productId: 'prod_1',
  planVersionId: 'ver_1',
  planVersion: 1,
  coverageType: 'FAMILY_FLOATER',
  status: 'ACTIVE',
  coverageStart: '2025-01-01',
  coverageEnd: '2026-01-01',
  sumInsuredPaise: 50000000,
  settledPaise: 0,
  remainingSumInsuredPaise: 50000000,
  deductiblePaise: 0,
  copayPercent: 10,
  waitingPeriodDays: 30,
  claimsEligibleFrom: '2025-01-01',
  members: [
    {
      memberRef: 'self',
      fullName: 'Test Member',
      relationship: 'SELF',
      dateOfBirth: '1990-01-01',
      age: 35,
      premiumPaise: 600000,
    },
    {
      memberRef: 'dep_1',
      fullName: 'Kid Rao',
      relationship: 'CHILD',
      dateOfBirth: '2020-01-01',
      age: 5,
      premiumPaise: 300000,
    },
  ],
}

vi.mock('@/shared/components/CoveragePicker', () => ({
  CoveragePicker: ({
    onChange,
    onSummaryChange,
  }: {
    onChange: (value: string) => void
    onSummaryChange?: (summary: unknown) => void
  }) => (
    <button
      type="button"
      onClick={() => {
        onChange('cov_1')
        onSummaryChange?.(paSummary)
      }}
    >
      pick-coverage
    </button>
  ),
}))

vi.mock('@/shared/components/ProviderPicker', () => ({
  ProviderPicker: ({ onChange }: { onChange: (value: string) => void }) => (
    <button type="button" onClick={() => onChange('prov_1')}>
      pick-provider
    </button>
  ),
}))

const investigation: Investigation = {
  id: 'inv_1',
  reference: 'INV-001',
  subjectType: 'CLAIM',
  subjectId: 'clm_1',
  memberId: 'mem_1',
  providerId: null,
  status: 'OPEN',
  assignedTo: null,
  findings: [],
  recommendation: 'NONE',
  recommendationNote: null,
  outcome: null,
  statusHistory: [
    { status: 'OPEN', changedAt: '2026-06-01T00:00:00.000Z', changedBy: 'usr_1', note: null },
  ],
  createdBy: 'usr_1',
  createdAt: '2026-06-01T00:00:00.000Z',
  updatedAt: '2026-06-01T00:00:00.000Z',
}

const priorAuthorization: PriorAuthorization = {
  id: 'pa_1',
  reference: 'PA-100',
  memberId: 'mem_1',
  coverageId: 'cov_1',
  productId: 'prod_1',
  productName: 'Care',
  planVersionId: 'ver_1',
  providerId: 'prov_1',
  providerName: 'City Hospital',
  procedureCode: 'CONSULT',
  procedureDescription: null,
  serviceDate: '2026-06-10',
  requestedAmountPaise: 500000,
  approvedAmountPaise: null,
  coveredMember: null,
  status: 'SUBMITTED',
  statusHistory: [
    { status: 'SUBMITTED', changedAt: '2026-06-01T00:00:00.000Z', changedBy: 'usr_1', note: null },
  ],
  createdAt: '2026-06-01T00:00:00.000Z',
  updatedAt: '2026-06-01T00:00:00.000Z',
}

const subjectOptions = {
  CLAIM: [
    { id: 'clm_1', label: 'CLM-100 · Meera Iyer · 2026-06-10' },
    { id: 'clm_2', label: 'CLM-101' },
  ],
  PRIOR_AUTHORIZATION: [{ id: 'pa_1', label: 'PA-099 · City Hospital' }],
}

function renderInvestigationDialog(overrides?: {
  subjectsLoading?: boolean
  subjectOptionsByType?: typeof subjectOptions
}) {
  const onClose = vi.fn()
  const onCreated = vi.fn()
  renderWithProviders(
    <CreateInvestigationDialog
      open
      onClose={onClose}
      onCreated={onCreated}
      subjectsLoading={overrides?.subjectsLoading ?? false}
      subjectOptionsByType={overrides?.subjectOptionsByType ?? subjectOptions}
    />,
  )
  return { onClose, onCreated }
}

describe('CreateInvestigationDialog', () => {
  it('creates an investigation for a selected claim', async () => {
    setRole('CLAIMS_ANALYST')
    vi.mocked(createInvestigation).mockResolvedValue(investigation)
    const { onClose, onCreated } = renderInvestigationDialog()

    await chooseMuiSelect('Claim or authorization', /CLM-100/)
    fireEvent.click(screen.getByRole('button', { name: 'Create investigation' }))

    await waitFor(() =>
      expect(vi.mocked(createInvestigation).mock.calls[0]?.[0]).toEqual({
        subjectType: 'CLAIM',
        subjectId: 'clm_1',
      }),
    )
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith('inv_1'))
    expect(onClose).toHaveBeenCalled()
  })

  it('switches subject type and shows prior authorizations', async () => {
    setRole('CLAIMS_ANALYST')
    renderInvestigationDialog()

    await chooseMuiSelect('Subject type', 'Prior authorization')
    await chooseMuiSelect('Claim or authorization', /PA-099/)

    fireEvent.click(screen.getByRole('button', { name: 'Create investigation' }))
    await waitFor(() =>
      expect(vi.mocked(createInvestigation).mock.calls[0]?.[0]).toEqual({
        subjectType: 'PRIOR_AUTHORIZATION',
        subjectId: 'pa_1',
      }),
    )
  })

  it('shows loading and empty captions', async () => {
    setRole('CLAIMS_ANALYST')
    const { unmount } = renderWithProviders(
      <CreateInvestigationDialog
        open
        onClose={vi.fn()}
        onCreated={vi.fn()}
        subjectsLoading
        subjectOptionsByType={{ CLAIM: [], PRIOR_AUTHORIZATION: [] }}
      />,
    )
    expect(await screen.findByText('Loading subjects…')).toBeTruthy()
    unmount()

    renderWithProviders(
      <CreateInvestigationDialog
        open
        onClose={vi.fn()}
        onCreated={vi.fn()}
        subjectsLoading={false}
        subjectOptionsByType={{ CLAIM: [], PRIOR_AUTHORIZATION: [] }}
      />,
    )
    expect(await screen.findByText('No claims or prior authorizations available.')).toBeTruthy()
  })

  it('validates subject selection and surfaces api errors', async () => {
    setRole('CLAIMS_ANALYST')
    vi.mocked(createInvestigation).mockRejectedValue(new Error('Investigation failed'))
    renderInvestigationDialog()

    fireEvent.click(screen.getByRole('button', { name: 'Create investigation' }))
    expect(await screen.findByText('Subject ID is required')).toBeTruthy()

    await chooseMuiSelect('Claim or authorization', /CLM-100/)
    fireEvent.click(screen.getByRole('button', { name: 'Create investigation' }))
    expect(await screen.findByText('Investigation failed')).toBeTruthy()
  })
})

describe('ProductFormDialog', () => {
  it('creates a plan product', async () => {
    setRole('PLATFORM_ADMIN')
    vi.mocked(createProduct).mockResolvedValue({
      id: 'prod_1',
      code: 'CARE_FLOATER',
      name: 'Care Floater',
      description: null,
      coverageType: 'FAMILY_FLOATER',
      sumInsured: 500000,
      deductible: 0,
      status: 'ACTIVE',
      createdAt: '2026-06-01T00:00:00.000Z',
      updatedAt: '2026-06-01T00:00:00.000Z',
    })
    const onCreated = vi.fn()
    renderWithProviders(<ProductFormDialog onClose={vi.fn()} onCreated={onCreated} />)

    fireEvent.change(screen.getByLabelText(/Product code/), {
      target: { value: 'care_floater' },
    })
    fireEvent.change(screen.getByLabelText(/Plan name/), {
      target: { value: 'Care Floater' },
    })
    fireEvent.change(screen.getByLabelText(/Description/), {
      target: { value: 'Family floater plan' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create plan' }))

    await waitFor(() => expect(createProduct).toHaveBeenCalled())
    expect(vi.mocked(createProduct).mock.calls[0]?.[0]).toMatchObject({
      code: 'CARE_FLOATER',
      name: 'Care Floater',
      description: 'Family floater plan',
      sumInsured: 500000,
      deductible: 0,
      status: 'ACTIVE',
    })
    await waitFor(() => expect(onCreated).toHaveBeenCalled())
  })

  it('validates required fields and surfaces api errors', async () => {
    setRole('PLATFORM_ADMIN')
    vi.mocked(createProduct).mockRejectedValue(new Error('Product exists'))
    renderWithProviders(<ProductFormDialog onClose={vi.fn()} onCreated={vi.fn()} />)

    fireEvent.change(screen.getByLabelText(/Product code/), { target: { value: 'x' } })
    fireEvent.change(screen.getByLabelText(/Plan name/), { target: { value: '' } })
    fireEvent.blur(screen.getByLabelText(/Product code/))
    fireEvent.blur(screen.getByLabelText(/Plan name/))
    fireEvent.click(screen.getByRole('button', { name: 'Create plan' }))
    expect(await screen.findByText(/Code must be 3-32 chars/)).toBeTruthy()
    expect(screen.getByText('Plan name is required')).toBeTruthy()
  })
})

describe('PriorAuthorizationForm', () => {
  async function setDate(label: RegExp, value: string) {
    const group = await screen.findByRole('group', { name: label })
    fireEvent.click(group)
    const day = within(group).getByLabelText('Day')
    fireEvent.paste(day, { clipboardData: { getData: () => value } })
  }

  it('submits a prior authorization with provider and covered member', async () => {
    setRole('POLICYHOLDER')
    vi.mocked(submitPriorAuthorization).mockResolvedValue(priorAuthorization)
    const onCreated = vi.fn()
    renderWithProviders(<PriorAuthorizationForm onCreated={onCreated} />)

    fireEvent.click(screen.getByText('pick-coverage'))
    fireEvent.click(screen.getByText('pick-provider'))
    await chooseMuiSelect('Patient / member treated', /Kid Rao/)
    fireEvent.change(screen.getByLabelText(/Procedure code/), {
      target: { value: 'CONSULT' },
    })
    await setDate(/Service date/, '10/06/2026')
    fireEvent.change(screen.getByLabelText(/Requested amount/), {
      target: { value: '5000' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Submit request' }))

    await waitFor(() => expect(submitPriorAuthorization).toHaveBeenCalled())
    expect(vi.mocked(submitPriorAuthorization).mock.calls[0]?.[0]).toMatchObject({
      coverageId: 'cov_1',
      providerId: 'prov_1',
      procedureCode: 'CONSULT',
      serviceDate: '2026-06-10',
      requestedAmountPaise: 500000,
      coveredMember: { memberRef: 'dep_1', fullName: 'Kid Rao', relationship: 'CHILD' },
    })
    await screen.findByText(/Submitted PA-100/)
    expect(onCreated).toHaveBeenCalled()
  })

  it('surfaces a submission error', async () => {
    setRole('POLICYHOLDER')
    vi.mocked(submitPriorAuthorization).mockRejectedValue(new Error('pa submit failed'))
    renderWithProviders(<PriorAuthorizationForm onCreated={vi.fn()} />)

    fireEvent.click(screen.getByText('pick-coverage'))
    fireEvent.change(screen.getByLabelText(/Procedure code/), {
      target: { value: 'CONSULT' },
    })
    const group = await screen.findByRole('group', { name: /Service date/ })
    fireEvent.click(group)
    fireEvent.paste(within(group).getByLabelText('Day'), {
      clipboardData: { getData: () => '10/06/2026' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Submit request' }))
    expect(await screen.findByText('pa submit failed')).toBeTruthy()
  })

  it('hides provider picker for provider staff and validates required fields', async () => {
    setRole('PROVIDER_STAFF')
    renderWithProviders(<PriorAuthorizationForm onCreated={vi.fn()} />)

    expect(screen.queryByText('pick-provider')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Submit request' }))
    expect(await screen.findByText('Procedure code is required')).toBeTruthy()
    expect(screen.getByText('Service date is required')).toBeTruthy()
  })
})
