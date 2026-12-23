import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { VersionFormDialog } from '@/features/products/VersionFormDialog'
import { renderWithProviders, chooseMuiSelect, stubFetch, jsonResponse } from './helpers'

const createdVersion = {
  id: 'ver_new',
  productId: 'prod_1',
  version: 3,
  status: 'DRAFT',
  effectiveFrom: '2025-01-01',
  effectiveTo: null,
  benefitRules: {
    sumInsured: 500000,
    roomRentCapPerDay: 5000,
    copayPercent: 10,
    exclusions: [],
  },
  eligibilityRules: {
    minEntryAge: 18,
    maxEntryAge: 65,
    maxChildAge: 25,
    allowedRelationships: ['SPOUSE', 'CHILD', 'PARENT'],
    waitingPeriodDays: 30,
  },
  premiumRules: {
    basePremiumPaise: 650000,
    ageBandLoadings: [{ minAge: 46, maxAge: 55, loadingBps: 2000 }],
    dependentLoadings: [{ relationship: 'CHILD', loadingBps: 1000 }],
    familyFloaterDiscountBps: 1000,
    gstBps: 1800,
  },
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
}

function renderDialog() {
  const onClose = vi.fn()
  const onCreated = vi.fn()
  renderWithProviders(
    <VersionFormDialog
      productId="prod_1"
      productSumInsured={500000}
      onClose={onClose}
      onCreated={onCreated}
    />,
  )
  return { onClose, onCreated }
}

describe('VersionFormDialog', () => {
  it('creates a draft version with age bands and dependent loadings', async () => {
    stubFetch((url, init) => {
      if (url.includes('/api/v1/products/prod_1/versions') && init?.method === 'POST') {
        return jsonResponse(createdVersion)
      }
      return undefined
    })
    const { onCreated } = renderDialog()
    const dialog = await screen.findByRole('dialog')

    fireEvent.click(within(dialog).getByRole('button', { name: /Add band/ }))
    fireEvent.click(within(dialog).getByRole('button', { name: /Add loading/ }))

    fireEvent.change(within(dialog).getByLabelText('Min age'), { target: { value: '46' } })
    fireEvent.change(within(dialog).getByLabelText('Max age'), { target: { value: '55' } })
    const loadingFields = within(dialog).getAllByLabelText('Loading (%)')
    fireEvent.change(loadingFields[0], { target: { value: '20' } })
    fireEvent.change(loadingFields[1], { target: { value: '10' } })

    await chooseMuiSelect('Relationship', 'CHILD')

    fireEvent.click(within(dialog).getByRole('button', { name: 'Create draft' }))

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/products/prod_1/versions'),
        expect.objectContaining({ method: 'POST' }),
      ),
    )
    const [, init] = vi.mocked(fetch).mock.calls.find(([url]) =>
      String(url).includes('/api/v1/products/prod_1/versions'),
    )!
    const body = JSON.parse(String(init?.body))
    expect(body.premiumRules.ageBandLoadings).toEqual([
      { minAge: 46, maxAge: 55, loadingBps: 2000 },
    ])
    expect(body.premiumRules.dependentLoadings).toEqual([
      { relationship: 'CHILD', loadingBps: 1000 },
    ])
    expect(body.benefitRules.sumInsured).toBe(500000)

    await waitFor(() => expect(onCreated).toHaveBeenCalled())
    await screen.findByText('Draft version created.')
  })

  it('supports removing array rows and surfaces api errors', async () => {
    stubFetch((url, init) => {
      if (url.includes('/api/v1/products/prod_1/versions') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({ error: { code: 'X', message: 'Version conflict' } }),
          { status: 500, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return undefined
    })
    renderDialog()
    const dialog = await screen.findByRole('dialog')

    fireEvent.click(within(dialog).getByRole('button', { name: /Add band/ }))
    fireEvent.click(within(dialog).getByRole('button', { name: /Add band/ }))
    expect(within(dialog).getAllByLabelText('Min age')).toHaveLength(2)

    fireEvent.click(within(dialog).getAllByLabelText('Remove age band')[0])
    expect(within(dialog).getAllByLabelText('Min age')).toHaveLength(1)
    fireEvent.change(within(dialog).getByLabelText('Min age'), { target: { value: '46' } })
    fireEvent.change(within(dialog).getByLabelText('Max age'), { target: { value: '55' } })
    fireEvent.change(within(dialog).getAllByLabelText('Loading (%)')[0], {
      target: { value: '20' },
    })

    fireEvent.click(within(dialog).getByRole('button', { name: /Add loading/ }))
    fireEvent.click(within(dialog).getByLabelText('Remove dependent loading'))
    expect(within(dialog).queryByLabelText('Relationship')).toBeNull()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Create draft' }))
    await screen.findByText('Version conflict')
  })

  it('validates required fields before submitting', async () => {
    stubFetch(() => undefined)
    renderDialog()
    const dialog = await screen.findByRole('dialog')

    fireEvent.change(within(dialog).getByLabelText(/^Copay/), { target: { value: '' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create draft' }))
    expect(await within(dialog).findByText('Copay is required')).toBeTruthy()
    expect(fetch).not.toHaveBeenCalledWith(
      expect.stringContaining('/versions'),
      expect.objectContaining({ method: 'POST' }),
    )
  })
})
