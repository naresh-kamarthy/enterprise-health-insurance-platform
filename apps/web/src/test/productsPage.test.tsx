import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ProductsPage } from '@/features/products/ProductsPage'
import { renderWithProviders, setRole, stubFetch, jsonResponse } from './helpers'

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

function makeVersion(status: string, version = 1) {
  return {
    id: `ver_${version}`,
    productId: 'prod_1',
    version,
    status,
    effectiveFrom: '2025-01-01',
    effectiveTo: null,
    benefitRules: {
      sumInsured: 500000,
      roomRentCapPerDay: null,
      copayPercent: 10,
      exclusions: [],
    },
    eligibilityRules: {
      minEntryAge: 18,
      maxEntryAge: 65,
      maxChildAge: 25,
      allowedRelationships: ['SPOUSE', 'CHILD'],
      waitingPeriodDays: 30,
    },
    premiumRules: {
      basePremiumPaise: 1200000,
      ageBandLoadings: [{ minAge: 46, maxAge: 55, loadingBps: 2000 }],
      dependentLoadings: [{ relationship: 'CHILD', loadingBps: 1000 }],
      familyFloaterDiscountBps: 500,
      gstBps: 1800,
    },
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
  }
}

function productsFetch(versions: unknown[] = [makeVersion('ACTIVE')]) {
  return (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    if (url.includes('/versions/') && url.includes('/status') && method === 'POST') {
      return jsonResponse(makeVersion('ACTIVE', 2))
    }
    if (url.includes('/versions/') && method === 'DELETE') {
      return jsonResponse({})
    }
    if (url.includes('/versions')) {
      return jsonResponse({ versions })
    }
    if (url.includes('/api/v1/products')) {
      return jsonResponse({ products: [product] })
    }
    return undefined
  }
}

describe('ProductsPage', () => {
  it('lets members browse plans and inspect version rules', async () => {
    setRole('POLICYHOLDER')
    stubFetch(productsFetch())
    renderWithProviders(<ProductsPage />)

    const card = (await screen.findByText('Health Individual')).closest(
      '[role="button"]',
    ) as HTMLElement
    expect(card).toBeTruthy()
    fireEvent.click(card)

    expect(await screen.findByText('Version 1')).toBeTruthy()
    expect(await screen.findByText('Floater discount')).toBeTruthy()
    expect(await screen.findByText('Age bands')).toBeTruthy()
    expect(await screen.findByText(/Base premium/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Selected' }))
    await waitFor(() => expect(screen.queryByText('Version 1')).toBeNull())

    fireEvent.keyDown(card, { key: 'Enter' })
    expect(await screen.findByText('Version 1')).toBeTruthy()
    fireEvent.keyDown(card, { key: ' ' })
    await waitFor(() => expect(screen.queryByText('Version 1')).toBeNull())
    fireEvent.keyDown(card, { key: 'Tab' })
    expect(screen.queryByText('Version 1')).toBeNull()
  })

  it('lets staff activate, retire, and delete plan versions', async () => {
    setRole('PLATFORM_ADMIN')
    stubFetch(productsFetch([makeVersion('DRAFT'), makeVersion('ACTIVE', 2)]))
    renderWithProviders(<ProductsPage />)

    expect(await screen.findByText('Health Individual')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Versions' }))

    expect(await screen.findByText('Version 1')).toBeTruthy()
    expect(await screen.findByText('Version 2')).toBeTruthy()
    expect((await screen.findAllByText('Dependent loadings')).length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: 'Activate' }))
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/products/prod_1/versions/ver_1/status'),
        expect.objectContaining({ method: 'POST' }),
      ),
    )
    await screen.findByText('Version status updated.')

    fireEvent.click(screen.getByRole('button', { name: 'Retire' }))
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/products/prod_1/versions/ver_2/status'),
        expect.objectContaining({ method: 'POST' }),
      ),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/products/prod_1/versions/ver_1'),
        expect.objectContaining({ method: 'DELETE' }),
      ),
    )
    await screen.findByText('Draft version deleted.')
  })

  it('opens the version dialog from the staff workspace', async () => {
    setRole('UNDERWRITER')
    stubFetch(productsFetch([]))
    renderWithProviders(<ProductsPage />)

    expect(await screen.findByText('Health Individual')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Versions' }))
    fireEvent.click(await screen.findByRole('button', { name: 'New draft version' }))
    expect(await screen.findByRole('dialog')).toBeTruthy()
  })

  it('surfaces version status and delete errors', async () => {
    setRole('PLATFORM_ADMIN')
    stubFetch((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      if (url.includes('/versions/') && method === 'POST') {
        return jsonResponse(
          { error: { code: 'X', message: 'Transition failed' } },
          500,
        )
      }
      if (url.includes('/versions/') && method === 'DELETE') {
        return jsonResponse({ error: { code: 'X', message: 'Delete failed' } }, 500)
      }
      if (url.includes('/versions')) {
        return jsonResponse({ versions: [makeVersion('DRAFT'), makeVersion('ACTIVE', 2)] })
      }
      if (url.includes('/api/v1/products')) {
        return jsonResponse({ products: [product] })
      }
      return undefined
    })
    renderWithProviders(<ProductsPage />)

    expect(await screen.findByText('Health Individual')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Versions' }))
    expect(await screen.findByText('Version 1')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Activate' }))
    expect(await screen.findByText('Transition failed')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Retire' }))
    await screen.findAllByText('Transition failed')

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Delete failed')).toBeTruthy()
  })

  it('creates a health plan through the product dialog', async () => {
    setRole('PLATFORM_ADMIN')
    const newProduct = {
      ...product,
      id: 'prod_new',
      code: 'NEW-PLAN',
      name: 'New Plan',
    }
    stubFetch((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      if (url.includes('/api/v1/products') && method === 'POST') {
        return jsonResponse(newProduct)
      }
      if (url.includes('/versions')) {
        return jsonResponse({ versions: [] })
      }
      if (url.includes('/api/v1/products')) {
        return jsonResponse({ products: [product, newProduct] })
      }
      return undefined
    })
    renderWithProviders(<ProductsPage />)

    expect(await screen.findByText('Health Individual')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'New health plan' }))
    const dialog = await screen.findByRole('dialog')

    fireEvent.change(within(dialog).getByLabelText(/Product code/), {
      target: { value: 'NEW-PLAN' },
    })
    fireEvent.change(within(dialog).getByLabelText(/Plan name/), {
      target: { value: 'New Plan' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create plan' }))

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/products'),
        expect.objectContaining({ method: 'POST' }),
      ),
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(await screen.findByText('New Plan')).toBeTruthy()
  })

  it('surfaces a product creation error', async () => {
    setRole('PLATFORM_ADMIN')
    stubFetch((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      if (url.includes('/api/v1/products') && method === 'POST') {
        return jsonResponse({ error: { code: 'X', message: 'create failed' } }, 500)
      }
      if (url.includes('/versions')) {
        return jsonResponse({ versions: [] })
      }
      if (url.includes('/api/v1/products')) {
        return jsonResponse({ products: [product] })
      }
      return undefined
    })
    renderWithProviders(<ProductsPage />)

    expect(await screen.findByText('Health Individual')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'New health plan' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(/Product code/), {
      target: { value: 'NEW-PLAN' },
    })
    fireEvent.change(within(dialog).getByLabelText(/Plan name/), {
      target: { value: 'New Plan' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create plan' }))
    expect(await screen.findByText('create failed')).toBeTruthy()
  })

  it('submits the version dialog from the staff workspace', async () => {
    setRole('UNDERWRITER')
    stubFetch((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      if (url.includes('/versions') && method === 'POST') {
        return jsonResponse(makeVersion('DRAFT', 3))
      }
      if (url.includes('/versions')) {
        return jsonResponse({ versions: [] })
      }
      if (url.includes('/api/v1/products')) {
        return jsonResponse({ products: [product] })
      }
      return undefined
    })
    renderWithProviders(<ProductsPage />)

    expect(await screen.findByText('Health Individual')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Versions' }))
    fireEvent.click(await screen.findByRole('button', { name: 'New draft version' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create draft' }))

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/products/prod_1/versions'),
        expect.objectContaining({ method: 'POST' }),
      ),
    )
    await screen.findByText('Draft version created.')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('renders floater labels and versions without optional premium rules', async () => {
    setRole('POLICYHOLDER')
    const floaterProduct = {
      ...product,
      id: 'prod_fam',
      code: 'FAMILY-FLOATER',
      name: 'Family Floater',
      coverageType: 'FAMILY_FLOATER',
    }
    const emptyRulesVersion = {
      ...makeVersion('ACTIVE'),
      productId: 'prod_fam',
      premiumRules: {
        basePremiumPaise: 900000,
        ageBandLoadings: [],
        dependentLoadings: [],
        familyFloaterDiscountBps: 0,
        gstBps: 1800,
      },
    }
    stubFetch((url: string) => {
      if (url.includes('/versions')) {
        return jsonResponse({ versions: [emptyRulesVersion] })
      }
      if (url.includes('/api/v1/products')) {
        return jsonResponse({ products: [floaterProduct] })
      }
      return undefined
    })
    renderWithProviders(<ProductsPage />)

    const card = (await screen.findByText('Family Floater')).closest(
      '[role="button"]',
    ) as HTMLElement
    expect(screen.getByText(/Family floater cover/)).toBeTruthy()
    fireEvent.click(card)

    expect(await screen.findByText('Version 1')).toBeTruthy()
    expect(screen.getByText(/Base premium/)).toBeTruthy()
    expect(screen.queryByText('Floater discount')).toBeNull()
    expect(screen.queryByText('Age bands')).toBeNull()
    expect(screen.queryByText('Dependent loadings')).toBeNull()
  })

  it('lets agents browse the catalogue read-only', async () => {
    setRole('AGENT')
    stubFetch(productsFetch())
    renderWithProviders(<ProductsPage />)

    const card = (await screen.findByText('Health Individual')).closest(
      '[role="button"]',
    ) as HTMLElement
    fireEvent.click(card)
    expect(await screen.findByText('Version 1')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'New health plan' })).toBeNull()
  })

  it('treats a dual agent-admin as staff rather than a browse role', async () => {
    setRole('AGENT', ['PLATFORM_ADMIN'])
    stubFetch(productsFetch())
    renderWithProviders(<ProductsPage />)

    expect(await screen.findByText('Health Individual')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Versions' }))
    expect(await screen.findByRole('button', { name: 'New draft version' })).toBeTruthy()
  })

  it('disables version actions while a status transition is pending', async () => {
    setRole('PLATFORM_ADMIN')
    stubFetch((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      if (url.includes('/versions/') && url.includes('/status') && method === 'POST') {
        return new Promise<Response>(() => {}) as never
      }
      return productsFetch([makeVersion('DRAFT'), makeVersion('ACTIVE', 2)])(url, init)
    })
    renderWithProviders(<ProductsPage />)

    expect(await screen.findByText('Health Individual')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Versions' }))
    expect(await screen.findByText('Version 1')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Activate' }))
    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: 'Activate' }) as HTMLButtonElement).disabled,
      ).toBe(true),
    )
  })

  it('filters the catalogue by name or code and shows the empty state', async () => {
    setRole('POLICYHOLDER')
    const alpha = { ...product, id: 'prod_a', code: 'ALP-1', name: 'Alpha Care' }
    const beta = { ...product, id: 'prod_b', code: 'BET-2', name: 'Beta Health' }
    stubFetch((url: string) => {
      if (url.includes('/versions')) {
        return jsonResponse({ versions: [] })
      }
      if (url.includes('/api/v1/products')) {
        return jsonResponse({ products: [alpha, beta] })
      }
      return undefined
    })
    renderWithProviders(<ProductsPage />)

    expect(await screen.findByText('Alpha Care')).toBeTruthy()
    expect(screen.getByText('Beta Health')).toBeTruthy()

    const search = screen.getByLabelText('Search plans')
    fireEvent.change(search, { target: { value: 'alp-1' } })
    await waitFor(() => expect(screen.queryByText('Beta Health')).toBeNull())
    expect(screen.getByText('Alpha Care')).toBeTruthy()

    fireEvent.change(search, { target: { value: 'beta' } })
    await waitFor(() => expect(screen.queryByText('Alpha Care')).toBeNull())
    expect(screen.getByText('Beta Health')).toBeTruthy()

    fireEvent.change(search, { target: { value: 'zzz' } })
    expect(await screen.findByText('No health plans match your search')).toBeTruthy()
  })

  it('staff view shows retired versions, empty premium rules, and floater subtitles', async () => {
    setRole('PLATFORM_ADMIN')
    const floater = {
      ...product,
      id: 'prod_f',
      code: 'FAM-1',
      name: 'Family Floater',
      coverageType: 'FAMILY_FLOATER',
    }
    const emptyDraft = {
      ...makeVersion('DRAFT'),
      premiumRules: {
        basePremiumPaise: 500000,
        ageBandLoadings: [],
        dependentLoadings: [],
        familyFloaterDiscountBps: 0,
        gstBps: 1800,
      },
    }
    const retired = {
      ...makeVersion('RETIRED', 3),
      productId: 'prod_f',
      premiumRules: emptyDraft.premiumRules,
    }
    stubFetch((url: string) => {
      if (url.includes('/versions')) {
        return jsonResponse({ versions: [emptyDraft, retired] })
      }
      if (url.includes('/api/v1/products')) {
        return jsonResponse({ products: [floater] })
      }
      return undefined
    })
    renderWithProviders(<ProductsPage />)

    expect(await screen.findByText(/Family floater · Sum insured/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Versions' }))

    expect(await screen.findByText('Version 1')).toBeTruthy()
    expect(await screen.findByText('Version 3')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Activate' })).toHaveLength(1)
    expect(screen.queryByText('Floater discount')).toBeNull()
    expect(screen.queryByText('Age bands')).toBeNull()
    expect(screen.queryByText('Dependent loadings')).toBeNull()
  })

  it('non-manager staff see the read-only staff layout', async () => {
    setRole('CLAIMS_ANALYST')
    stubFetch(productsFetch())
    renderWithProviders(<ProductsPage />)

    expect(await screen.findByText('Health Individual')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'New health plan' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Versions' }))
    expect(await screen.findByText('Version 1')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'New draft version' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Activate' })).toBeNull()
  })

  it('surfaces catalogue and version load errors', async () => {
    setRole('POLICYHOLDER')
    stubFetch((url: string) => {
      if (url.includes('/versions')) {
        return jsonResponse({ error: { code: 'X', message: 'versions failed' } }, 500)
      }
      if (url.includes('/api/v1/products')) {
        return jsonResponse({ error: { code: 'X', message: 'products failed' } }, 500)
      }
      return undefined
    })
    const first = renderWithProviders(<ProductsPage />)
    expect(await screen.findByText('products failed')).toBeTruthy()
    first.unmount()

    stubFetch((url: string) => {
      if (url.includes('/versions')) {
        return jsonResponse({ error: { code: 'X', message: 'versions failed' } }, 500)
      }
      if (url.includes('/api/v1/products')) {
        return jsonResponse({ products: [product] })
      }
      return undefined
    })
    renderWithProviders(<ProductsPage />)
    const card = (await screen.findByText('Health Individual')).closest(
      '[role="button"]',
    ) as HTMLElement
    fireEvent.click(card)
    expect(await screen.findByText('versions failed')).toBeTruthy()
  })

  it('surfaces version load errors in the staff workspace', async () => {
    setRole('UNDERWRITER')
    stubFetch((url: string) => {
      if (url.includes('/versions')) {
        return jsonResponse({ error: { code: 'X', message: 'versions failed' } }, 500)
      }
      if (url.includes('/api/v1/products')) {
        return jsonResponse({ products: [product] })
      }
      return undefined
    })
    renderWithProviders(<ProductsPage />)

    expect(await screen.findByText('Health Individual')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Versions' }))
    expect(await screen.findByText('versions failed')).toBeTruthy()
  })

  it('opens the version dialog for a product missing from the catalogue list', async () => {
    setRole('UNDERWRITER')
    const newProduct = { ...product, id: 'prod_new', code: 'NEW-PLAN', name: 'New Plan' }
    stubFetch((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      if (url.includes('/api/v1/products') && method === 'POST') {
        return jsonResponse(newProduct)
      }
      if (url.includes('/versions')) {
        return jsonResponse({ versions: [] })
      }
      if (url.includes('/api/v1/products')) {
        return jsonResponse({ products: [product] })
      }
      return undefined
    })
    renderWithProviders(<ProductsPage />)

    expect(await screen.findByText('Health Individual')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'New health plan' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(/Product code/), {
      target: { value: 'NEW-PLAN' },
    })
    fireEvent.change(within(dialog).getByLabelText(/Plan name/), {
      target: { value: 'New Plan' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create plan' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    fireEvent.click(await screen.findByRole('button', { name: 'New draft version' }))
    expect(await screen.findByRole('dialog')).toBeTruthy()
  })
})
