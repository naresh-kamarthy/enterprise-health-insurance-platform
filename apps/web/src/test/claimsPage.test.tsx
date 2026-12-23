import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Claim, PriorAuthorization } from '@ehim/contracts'
import { ClaimsPage } from '@/features/claims/ClaimsPage'
import {
  fetchMyClaims,
  fetchMyPriorAuthorizations,
} from '@/features/claims/api'
import { fetchMemberDirectory } from '@/features/members/api'
import { fetchMyProfile } from '@/features/quotes/api'
import { renderWithProviders, setRole, stubFetch } from './helpers'

vi.mock('@/features/claims/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/claims/api')>()
  return {
    ...actual,
    fetchMyClaims: vi.fn(async () => []),
    fetchMyPriorAuthorizations: vi.fn(async () => []),
    fetchReviewQueue: vi.fn(async () => ({ priorAuthorizations: [], claims: [] })),
  }
})

vi.mock('@/features/members/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/members/api')>()
  return { ...actual, fetchMemberDirectory: vi.fn(async () => []) }
})

vi.mock('@/features/quotes/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/quotes/api')>()
  return {
    ...actual,
    fetchMyProfile: vi.fn(async () => ({
      id: 'mem_1',
      userId: 'usr_1',
      fullName: 'Self Member',
      dateOfBirth: '1990-01-01',
      gender: 'FEMALE',
      phone: null,
      email: null,
      address: null,
      status: 'ACTIVE',
      createdAt: '2025-01-01T00:00:00.000Z',
      updatedAt: '2025-01-01T00:00:00.000Z',
    })),
  }
})

vi.mock('@/features/providers/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/providers/api')>()
  return { ...actual, fetchProviders: vi.fn(async () => []) }
})

vi.mock('@/features/products/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/products/api')>()
  return { ...actual, fetchProducts: vi.fn(async () => []) }
})

vi.mock('@/features/coverage/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/coverage/api')>()
  return { ...actual, fetchRenewalNotices: vi.fn(async () => []) }
})

vi.mock('@/features/auth/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/auth/api')>()
  return {
    ...actual,
    fetchMe: vi.fn(async () => ({ accountStatus: 'ACTIVE' })),
    logout: vi.fn(async () => undefined),
    refreshSession: vi.fn(async () => null),
  }
})

vi.mock('@/features/claims/DocumentsPanel', () => ({
  DocumentsPanel: () => <div data-testid="documents-panel" />,
}))

vi.mock('@/features/claims/PriorAuthorizationForm', () => ({
  PriorAuthorizationForm: ({ onCreated }: { onCreated: () => void }) => (
    <button type="button" onClick={onCreated}>pa-created</button>
  ),
}))

vi.mock('@/features/claims/ClaimForm', () => ({
  ClaimForm: ({ onCreated }: { onCreated: () => void }) => (
    <button type="button" onClick={onCreated}>claim-created</button>
  ),
}))

vi.mock('@/features/claims/ReviewQueuePanel', () => ({
  ReviewQueuePanel: ({ onChanged }: { onChanged: () => void }) => (
    <button type="button" onClick={onChanged}>queue-changed</button>
  ),
}))

let socketOptions: { onConnect?: (socket: { emit: ReturnType<typeof vi.fn> }) => void } | undefined
vi.mock('@/shared/lib/useServiceSocket', () => ({
  useServiceSocket: vi.fn((opts: typeof socketOptions) => {
    socketOptions = opts
  }),
}))

const historyEntry = {
  status: 'SUBMITTED',
  changedAt: '2026-06-01T00:00:00.000Z',
  changedBy: 'usr_1',
  note: null,
}

function pa(status: PriorAuthorization['status'], id: string): PriorAuthorization {
  return {
    id,
    reference: `PA-${id}`,
    memberId: 'mem_1',
    coverageId: 'cov_1',
    productId: 'prod_1',
    productName: 'Care Plan',
    planVersionId: 'ver_1',
    providerId: 'prov_1',
    providerName: 'City Hospital',
    procedureCode: 'CONSULT',
    procedureDescription: null,
    serviceDate: '2026-06-10',
    requestedAmountPaise: 500000,
    approvedAmountPaise: null,
    coveredMember: null,
    status,
    statusHistory: [historyEntry],
    createdAt: '2026-06-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
  }
}

function claim(status: Claim['status'], id: string): Claim {
  return {
    id,
    reference: `CLM-${id}`,
    memberId: 'mem_1',
    coverageId: 'cov_1',
    productId: 'prod_1',
    productName: 'Care Plan',
    planVersionId: 'ver_1',
    providerId: 'prov_1',
    providerName: 'City Hospital',
    priorAuthorizationId: null,
    serviceDateFrom: '2026-06-01',
    serviceDateTo: '2026-06-05',
    diagnosisCodes: [],
    procedureCodes: ['CONSULT'],
    description: null,
    claimedAmountPaise: 100000,
    approvedAmountPaise: null,
    deductiblePaise: null,
    copayPaise: null,
    payableAmountPaise: null,
    coveredMember: null,
    status,
    statusHistory: [historyEntry],
    signals: [],
    decisionSource: null,
    autoAdjudication: null,
    createdAt: '2026-06-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
  }
}

describe('ClaimsPage intake lists', () => {
  it('renders prior authorizations across all statuses for a policyholder', async () => {
    stubFetch(() => new Response('{}', { status: 404 }))
    setRole('POLICYHOLDER')
    vi.mocked(fetchMyPriorAuthorizations).mockResolvedValue([
      pa('SUBMITTED', 'pa_1'),
      pa('UNDER_REVIEW', 'pa_2'),
      pa('APPROVED', 'pa_3'),
      pa('DENIED', 'pa_4'),
      pa('WITHDRAWN', 'pa_5'),
    ])
    vi.mocked(fetchMyClaims).mockResolvedValue([claim('APPROVED', 'clm_1')])
    renderWithProviders(<ClaimsPage />)

    expect(await screen.findByText('PA-pa_1')).toBeTruthy()
    expect(screen.getByText('PA-pa_5')).toBeTruthy()
    // PA list tab shows all statuses incl. journey steppers.
    expect(screen.getAllByRole('img', { name: /Authorization progress/ })).toHaveLength(5)

    fireEvent.click(screen.getByRole('tab', { name: /Claims/ }))
    expect(await screen.findByText('CLM-clm_1')).toBeTruthy()
  })

  it('resolves member names via the directory for staff roles', async () => {
    stubFetch(() => new Response('{}', { status: 404 }))
    setRole('CLAIMS_ANALYST')
    vi.mocked(fetchMyPriorAuthorizations).mockResolvedValue([pa('SUBMITTED', 'pa_9')])
    vi.mocked(fetchMemberDirectory).mockResolvedValue([
      { id: 'mem_1', fullName: 'Directory Member', status: 'ACTIVE' },
    ])
    renderWithProviders(<ClaimsPage />)

    fireEvent.click(await screen.findByRole('tab', { name: /Prior authorizations/ }))
    expect(await screen.findByText(/Directory Member/)).toBeTruthy()
    expect(fetchMemberDirectory).toHaveBeenCalled()
    expect(fetchMyProfile).not.toHaveBeenCalled()
  })

  it('invalidates queries when intake forms report creation', async () => {
    stubFetch(() => new Response('{}', { status: 404 }))
    setRole('POLICYHOLDER')
    renderWithProviders(<ClaimsPage />)

    fireEvent.click(await screen.findByText('pa-created'))
    fireEvent.click(screen.getByRole('tab', { name: /Claims/ }))
    fireEvent.click(await screen.findByText('claim-created'))
    await waitFor(() =>
      expect(vi.mocked(fetchMyPriorAuthorizations)).toHaveBeenCalled(),
    )
  })

  it('renders claim card meta fallbacks', async () => {
    stubFetch(() => new Response('{}', { status: 404 }))
    setRole('POLICYHOLDER')
    vi.mocked(fetchMyClaims).mockResolvedValue([
      {
        ...claim('RECEIVED', 'clm_sparse'),
        serviceDateTo: null,
        providerName: null,
        productName: null,
        decisionSource: 'AUTOMATION',
        autoAdjudication: null,
      } as Claim,
    ])
    renderWithProviders(<ClaimsPage />)

    fireEvent.click(await screen.findByRole('tab', { name: /Claims/ }))
    expect(await screen.findByText('CLM-clm_sparse')).toBeTruthy()
    expect(screen.getByText('Auto-decided')).toBeTruthy()
    expect(screen.getByText(/prov_1/)).toBeTruthy()
    expect(screen.getByText(/prod_1/)).toBeTruthy()
  })

  it('labels intake meta by role', async () => {
    stubFetch(() => new Response('{}', { status: 404 }))
    vi.mocked(fetchMyPriorAuthorizations).mockResolvedValue([pa('SUBMITTED', 'pa_role')])

    setRole('PROVIDER_STAFF')
    const staff = renderWithProviders(<ClaimsPage />)
    expect(await screen.findByText(/Policyholder:/)).toBeTruthy()
    staff.unmount()

    setRole('AGENT')
    const agentView = renderWithProviders(<ClaimsPage />)
    expect(await screen.findByText(/Client:/)).toBeTruthy()
    agentView.unmount()

    setRole('AGENT', ['PLATFORM_ADMIN'])
    renderWithProviders(<ClaimsPage />)
    expect(await screen.findByText(/Member:/)).toBeTruthy()
  })

  it('subscribes to intake updates over the service socket', async () => {
    stubFetch(() => new Response('{}', { status: 404 }))
    setRole('POLICYHOLDER')
    vi.mocked(fetchMyPriorAuthorizations).mockResolvedValue([pa('SUBMITTED', 'pa_7')])
    vi.mocked(fetchMyClaims).mockResolvedValue([claim('RECEIVED', 'clm_7')])
    renderWithProviders(<ClaimsPage />)
    await screen.findByText('PA-pa_7')

    const emit = vi.fn()
    act(() => {
      socketOptions?.onConnect?.({ emit })
    })
    expect(emit).toHaveBeenCalledWith('subscribe', { kind: 'claim', id: 'clm_7' })
    expect(emit).toHaveBeenCalledWith('subscribe', {
      kind: 'priorAuthorization',
      id: 'pa_7',
    })
  })
})
