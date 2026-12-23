import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  AsyncState,
  EmptyState,
  PageHeader,
  RecordRow,
  SectionCard,
  StatCard,
  StatusChip,
} from './ui'
import { LiveBadge } from './LiveBadge'
import { DialogSection } from './dialogUi'
import { BrandPanel } from './BrandPanel'
import { ProviderPicker } from './ProviderPicker'
import { PolicyAdminPanel } from './PolicyAdminPanel'
import { CoveragePicker } from './CoveragePicker'
import { useAuthStore } from '@/features/auth/authStore'
import { ToastProvider } from './Toast'
import type { Coverage } from '@ehim/contracts'

vi.mock('@/features/providers/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/providers/api')>()
  return {
    ...actual,
    fetchProviders: vi.fn(async () => [
      { id: 'prv_1', name: 'City Hospital', type: 'HOSPITAL', status: 'ACTIVE' },
    ]),
  }
})

vi.mock('@/features/coverage/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/coverage/api')>()
  const coverage = {
    id: 'cov_1',
    memberId: 'mem_1',
    productId: 'prod_1',
    planVersionId: 'pv_1',
    coverageType: 'INPATIENT',
    status: 'ACTIVE',
    coverageStart: '2025-01-01',
    coverageEnd: '2026-01-01',
    planVersion: 'v1',
    premium: { totalPremiumPaise: 500000, currency: 'INR' },
    productName: 'Gold Health',
    members: [{ memberId: 'mem_1', displayName: 'Test Member', relationship: 'SELF' }],
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
  }
  return {
    ...actual,
    fetchMyCoverages: vi.fn(async () => [coverage]),
    fetchMemberEligibility: vi.fn(async () => ({
      eligible: true,
      memberId: 'mem_1',
      productId: 'prod_1',
      coverages: [coverage],
    })),
    cancelCoverage: vi.fn(async () => coverage),
    reinstateCoverage: vi.fn(async () => coverage),
  }
})

vi.mock('@/features/products/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/products/api')>()
  return {
    ...actual,
    fetchProducts: vi.fn(async () => [
      {
        id: 'prod_1',
        code: 'GOLD',
        name: 'Gold Health',
        status: 'PUBLISHED',
        coverageTypes: ['INPATIENT'],
        sumInsured: 500000,
        deductible: 0,
        benefits: [],
        createdAt: '2025-01-01T00:00:00.000Z',
        updatedAt: '2025-01-01T00:00:00.000Z',
      },
    ]),
  }
})

vi.mock('@/features/members/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/members/api')>()
  return {
    ...actual,
    searchMembers: vi.fn(async () => []),
    fetchMemberDirectory: vi.fn(async () => []),
  }
})

vi.mock('@/features/agents/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/agents/api')>()
  return { ...actual, getMyAgent: vi.fn(async () => null) }
})

vi.mock('@/features/claims/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/claims/api')>()
  return {
    ...actual,
    fetchMyClaims: vi.fn(async () => []),
    fetchMyPriorAuthorizations: vi.fn(async () => []),
    fetchCoverageClaimSummary: vi.fn(async () => null),
  }
})

function renderUi(ui: React.ReactNode) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <MemoryRouter>{ui}</MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  )
}

const coverage = {
  id: 'cov_1',
  memberId: 'mem_1',
  productId: 'prod_1',
  planVersionId: 'pv_1',
  coverageType: 'INPATIENT',
  status: 'ACTIVE',
  coverageStart: '2025-01-01',
  coverageEnd: '2026-01-01',
  planVersion: 'v1',
  premium: { totalPremiumPaise: 500000, currency: 'INR' },
  productName: 'Gold Health',
  members: [{ memberId: 'mem_1', displayName: 'Test Member', relationship: 'SELF' }],
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
} as unknown as Coverage

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useAuthStore.setState({ accessToken: null, principal: null, isHydrating: false })
})

describe('shared UI components', () => {
  it('renders SectionCard with header, actions and content', () => {
    renderUi(
      <SectionCard title="Title" subtitle="Sub" eyebrow="Eye" actions={<span>act</span>}>
        <div>body</div>
      </SectionCard>,
    )
    expect(screen.getByText('Title')).toBeTruthy()
    expect(screen.getByText('Sub')).toBeTruthy()
    expect(screen.getByText('Eye')).toBeTruthy()
    expect(screen.getByText('body')).toBeTruthy()
  })

  it('renders RecordRow with title, subtitle, chips and click', () => {
    const onClick = vi.fn()
    renderUi(
      <RecordRow
        title="Row title"
        subtitle="Row sub"
        chips={<StatusChip status="ACTIVE" />}
        onClick={onClick}
      />,
    )
    expect(screen.getByText('Row title')).toBeTruthy()
    screen.getByText('Row title').closest('div')?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })

  it('renders StatCard tones', () => {
    renderUi(
      <>
        <StatCard label="A" value="1" tone="success" hint="hint" onClick={() => undefined} />
        <StatCard label="B" value="2" tone="warning" />
        <StatCard label="C" value="3" tone="error" />
        <StatCard label="D" value="4" tone="neutral" />
      </>,
    )
    expect(screen.getByText('A')).toBeTruthy()
    expect(screen.getByText('D')).toBeTruthy()
  })

  it('renders StatusChip labels for known and unknown statuses', () => {
    renderUi(
      <>
        <StatusChip status="UNDER_REVIEW" />
        <StatusChip status="CUSTOM_STATE" size="medium" />
      </>,
    )
    expect(screen.getByText('Under Review')).toBeTruthy()
    expect(screen.getByText('Custom State')).toBeTruthy()
  })

  it('renders EmptyState and AsyncState variants', () => {
    renderUi(
      <>
        <EmptyState title="Empty title" description="Empty desc" action={<button>Go</button>} />
        <AsyncState isPending={false} isError={false} isEmpty={false}><div>loaded</div></AsyncState>
        <AsyncState isPending isError={false}><div>pending</div></AsyncState>
        <AsyncState isPending={false} isError error={new Error('boom')}><div>err</div></AsyncState>
        <AsyncState isPending={false} isError><div>err2</div></AsyncState>
        <AsyncState isPending={false} isError={false} isEmpty emptyTitle="EmptyAsync"><div>empty</div></AsyncState>
      </>,
    )
    expect(screen.getByText('Empty title')).toBeTruthy()
    expect(screen.getByText('loaded')).toBeTruthy()
    expect(screen.getByLabelText('Loading content')).toBeTruthy()
    expect(screen.getByText('boom')).toBeTruthy()
    expect(screen.getByText('Something went wrong while loading this view.')).toBeTruthy()
    expect(screen.getByText('EmptyAsync')).toBeTruthy()
  })

  it('renders PageHeader, LiveBadge, DialogSection and BrandPanel', () => {
    renderUi(
      <>
        <PageHeader title="Header" subtitle="Sub" eyebrow="E" actions={<button>Act</button>} />
        <LiveBadge syncIntervalSeconds={30} />
        <DialogSection title="Section" caption="Cap"><div>inner</div></DialogSection>
        <BrandPanel />
      </>,
    )
    expect(screen.getByText('Header')).toBeTruthy()
    expect(screen.getByText(/LIVE · 30S SYNC/)).toBeTruthy()
    expect(screen.getByText('Section')).toBeTruthy()
  })

  it('renders ProviderPicker with providers', async () => {
    renderUi(<ProviderPicker providerId="" onChange={() => undefined} />)
    expect((await screen.findAllByText(/Treating provider/)).length).toBeGreaterThan(0)
  })

  it('renders PolicyAdminPanel for active coverage', () => {
    renderUi(<PolicyAdminPanel coverage={coverage} />)
    expect(screen.getByText(/cancel/i)).toBeTruthy()
  })

  it('renders CoveragePicker for a policyholder', async () => {
    useAuthStore.setState({
      accessToken: 't',
      principal: { subject: 'u1', roles: ['POLICYHOLDER'], displayName: 'T', accountStatus: 'ACTIVE' },
      isHydrating: false,
    })
    renderUi(<CoveragePicker coverageId="" onChange={() => undefined} />)
    expect((await screen.findAllByText('Coverage')).length).toBeGreaterThan(0)
  })

  it('renders CoveragePicker staff branch for UNDERWRITER', async () => {
    useAuthStore.setState({
      accessToken: 't',
      principal: { subject: 'u2', roles: ['UNDERWRITER'], displayName: 'U', accountStatus: 'ACTIVE' },
      isHydrating: false,
    })
    renderUi(<CoveragePicker coverageId="" onChange={() => undefined} label="Pick cover" />)
    const input = await screen.findByRole('combobox')
    expect(input).toBeTruthy()
  })
})
