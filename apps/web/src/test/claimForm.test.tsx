import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ClaimForm } from '@/features/claims/ClaimForm'
import { registerClaim } from '@/features/claims/api'
import { renderWithProviders, setRole, chooseMuiSelect } from './helpers'

vi.mock('@/features/claims/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/claims/api')>()
  return { ...actual, registerClaim: vi.fn() }
})

const summary = {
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
    <>
      <button
        type="button"
        onClick={() => {
          onChange('cov_1')
          onSummaryChange?.(summary)
        }}
      >
        pick-coverage
      </button>
      <button type="button" onClick={() => onChange('cov_2')}>
        pick-coverage-bare
      </button>
    </>
  ),
}))

vi.mock('@/shared/components/ProviderPicker', () => ({
  ProviderPicker: ({ onChange }: { onChange: (value: string) => void }) => (
    <button type="button" onClick={() => onChange('prov_1')}>
      pick-provider
    </button>
  ),
}))

async function setDate(label: string | RegExp, value: string) {
  const group = await screen.findByRole('group', { name: label })
  fireEvent.click(group)
  const day = within(group).getByLabelText('Day')
  fireEvent.paste(day, { clipboardData: { getData: () => value } })
}

describe('ClaimForm', () => {
  it('registers a claim with provider, patient, codes and description', async () => {
    vi.mocked(registerClaim).mockResolvedValue({
      reference: 'CLM-100',
      status: 'SUBMITTED',
    } as never)
    const onCreated = vi.fn()
    setRole('POLICYHOLDER')
    renderWithProviders(<ClaimForm onCreated={onCreated} />)

    fireEvent.click(screen.getByText('pick-coverage'))
    fireEvent.click(screen.getByText('pick-provider'))

    await chooseMuiSelect('Patient / member treated', /Kid Rao/)
    await setDate(/Service from/, '10/06/2025')
    await setDate(/Service to/, '15/06/2025')

    fireEvent.change(screen.getByLabelText(/^Claimed amount/), {
      target: { value: '5000' },
    })
    fireEvent.change(screen.getByLabelText(/Procedure codes/), {
      target: { value: 'ABC-1, DEF-2' },
    })
    fireEvent.change(screen.getByLabelText(/Description/), {
      target: { value: 'Hospitalisation' },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Register claim' }))

    await waitFor(() => expect(registerClaim).toHaveBeenCalled())
    expect(registerClaim).toHaveBeenCalledWith(
      expect.objectContaining({
        coverageId: 'cov_1',
        providerId: 'prov_1',
        serviceDateFrom: '2025-06-10',
        serviceDateTo: '2025-06-15',
        claimedAmountPaise: 500000,
        coveredMember: {
          memberRef: 'dep_1',
          fullName: 'Kid Rao',
          relationship: 'CHILD',
        },
        procedureCodes: ['ABC-1', 'DEF-2'],
        description: 'Hospitalisation',
      }),
      expect.anything(),
    )
    await screen.findByText(/Registered CLM-100/)
    expect(onCreated).toHaveBeenCalled()
  })

  it('submits a minimal claim for provider staff without optional fields', async () => {
    vi.mocked(registerClaim).mockResolvedValue({
      reference: 'CLM-101',
      status: 'SUBMITTED',
    } as never)
    setRole('PROVIDER_STAFF')
    renderWithProviders(<ClaimForm onCreated={vi.fn()} />)

    expect(screen.queryByText('pick-provider')).toBeNull()
    fireEvent.click(screen.getByText('pick-coverage-bare'))
    await setDate(/Service from/, '01/07/2025')
    fireEvent.change(screen.getByLabelText(/^Claimed amount/), {
      target: { value: '100' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Register claim' }))

    await waitFor(() => expect(registerClaim).toHaveBeenCalled())
    const payload = vi.mocked(registerClaim).mock.calls[0][0] as Record<string, unknown>
    expect(payload).toEqual({
      coverageId: 'cov_2',
      serviceDateFrom: '2025-07-01',
      claimedAmountPaise: 10000,
    })
  })

  it('shows the api error and date-order validation', async () => {
    vi.mocked(registerClaim).mockRejectedValue(new Error('Coverage not eligible'))
    setRole('POLICYHOLDER')
    renderWithProviders(<ClaimForm onCreated={vi.fn()} />)

    fireEvent.click(screen.getByText('pick-coverage-bare'))
    await setDate(/Service from/, '15/06/2025')
    await setDate(/Service to/, '10/06/2025')
    fireEvent.change(screen.getByLabelText(/^Claimed amount/), {
      target: { value: '200' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Register claim' }))
    expect(
      await screen.findByText('End date must be on or after the start date'),
    ).toBeTruthy()
    expect(registerClaim).not.toHaveBeenCalled()

    await setDate(/Service to/, '20/06/2025')
    fireEvent.click(screen.getByRole('button', { name: 'Register claim' }))
    await screen.findByText('Coverage not eligible')
  })
})
