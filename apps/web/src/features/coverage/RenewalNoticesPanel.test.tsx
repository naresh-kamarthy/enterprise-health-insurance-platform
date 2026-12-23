import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RenewalNotice } from '@ehim/contracts'
import { fetchRenewalNotices, markRenewalNoticeRead } from './api'
import { RenewalNoticesPanel } from './RenewalNoticesPanel'
import { ToastProvider } from '@/shared/components/Toast'

vi.mock('./api', () => ({
  fetchRenewalNotices: vi.fn(),
  markRenewalNoticeRead: vi.fn(),
}))

const notice: RenewalNotice = {
  id: 'notice-1',
  coverageId: 'coverage-1',
  message: 'Your health coverage is scheduled to end. Review renewal options.',
  renewalDate: '2027-01-11',
  daysBeforeRenewal: 30,
  createdAt: '2026-12-12T00:00:00.000Z',
  readAt: null,
}

function renderPanel() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RenewalNoticesPanel />
      </ToastProvider>
    </QueryClientProvider>,
  )
}

describe('RenewalNoticesPanel', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('shows notices and marks an owned notice as read', async () => {
    vi.mocked(fetchRenewalNotices)
      .mockResolvedValueOnce([notice])
      .mockResolvedValueOnce([])
    vi.mocked(markRenewalNoticeRead).mockResolvedValue({
      ...notice,
      readAt: '2026-12-12T01:00:00.000Z',
    })

    renderPanel()

    expect(await screen.findByText(notice.message)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Mark as read' }))

    await waitFor(() => {
      expect(markRenewalNoticeRead).toHaveBeenCalledWith(notice.id, expect.anything())
    })
    expect(await screen.findByText('You have no renewal notices.')).toBeTruthy()
  })

  it('surfaces a mark-as-read error', async () => {
    vi.mocked(fetchRenewalNotices).mockResolvedValue([notice])
    vi.mocked(markRenewalNoticeRead).mockRejectedValue(new Error('mark read failed'))

    renderPanel()

    expect(await screen.findByText(notice.message)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Mark as read' }))
    expect(await screen.findByText('mark read failed')).toBeTruthy()
  })
})
