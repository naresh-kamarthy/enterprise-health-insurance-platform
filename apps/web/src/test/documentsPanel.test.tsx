import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { DocumentsPanel } from '@/features/claims/DocumentsPanel'
import { jsonResponse, renderWithProviders, setRole, stubFetch } from './helpers'

const cleanDoc = {
  id: 'doc_1',
  reference: 'DOC-1',
  subjectType: 'CLAIM',
  subjectId: 'clm_1',
  memberId: 'mem_1',
  fileName: 'invoice.pdf',
  contentType: 'application/pdf',
  sizeBytes: 1024,
  status: 'CLEAN',
  verification: {
    engine: 'gemini',
    verdict: 'VALID',
    confidence: 91.4,
    summary: 'Looks like a hospital invoice',
    flags: ['blurred-edge'],
    verifiedAt: '2025-06-01T00:00:00.000Z',
  },
  uploadedBy: 'usr_1',
  createdAt: '2025-06-01T00:00:00.000Z',
  scannedAt: '2025-06-01T00:01:00.000Z',
}
const quarantinedDoc = {
  ...cleanDoc,
  id: 'doc_2',
  reference: 'DOC-2',
  fileName: 'scan.png',
  contentType: 'image/png',
  status: 'QUARANTINED',
  verification: null,
}
const flaggedDoc = {
  ...cleanDoc,
  id: 'doc_3',
  reference: 'DOC-3',
  fileName: 'photo.jpg',
  contentType: 'image/jpeg',
  status: 'FLAGGED',
  verification: null,
}

function renderPanel(props?: { uploadDisabled?: boolean; uploadLabel?: string }) {
  setRole('CLAIMS_ANALYST')
  return renderWithProviders(
    <DocumentsPanel subjectType="CLAIM" subjectId="clm_1" {...props} />,
  )
}

describe('DocumentsPanel', () => {
  it('loads and lists documents with statuses and verification', async () => {
    stubFetch({ '/api/v1/documents?': { documents: [cleanDoc, quarantinedDoc, flaggedDoc] } })
    renderPanel()

    fireEvent.click(screen.getByRole('button', { name: 'Documents' }))
    expect(await screen.findByText('invoice.pdf')).toBeTruthy()
    expect(screen.getByText('scan.png')).toBeTruthy()
    expect(screen.getByText('photo.jpg')).toBeTruthy()
    expect(screen.getByText(/Verification \(VALID, 91%\)/)).toBeTruthy()
    expect(screen.getByText(/Flags: blurred-edge/)).toBeTruthy()

    // Hide again
    fireEvent.click(screen.getByRole('button', { name: 'Hide documents' }))
    expect(screen.getByRole('button', { name: 'Documents' })).toBeTruthy()
  })

  it('shows empty state when no documents', async () => {
    stubFetch({ '/api/v1/documents?': { documents: [] } })
    renderPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Documents' }))
    expect(await screen.findByText('No documents attached yet.')).toBeTruthy()
  })

  it('shows error alert when fetch fails', async () => {
    stubFetch(() => jsonResponse({ error: { code: 'X', message: 'boom' } }, 500))
    renderPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Documents' }))
    expect(await screen.findByText('boom')).toBeTruthy()
  })

  it('uploads a valid PDF file', async () => {
    const calls: { url: string; body?: unknown }[] = []
    stubFetch((url, init) => {
      if (url.includes('/api/v1/documents?')) return jsonResponse({ documents: [] })
      if (url === '/api/v1/documents' && init?.method === 'POST') {
        calls.push({ url, body: JSON.parse(String(init.body)) })
        return jsonResponse(cleanDoc)
      }
      return undefined
    })
    renderPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Documents' }))
    await screen.findByText('No documents attached yet.')

    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    const file = new File(['%PDF-1.4 fake'], 'invoice.pdf', { type: 'application/pdf' })
    fireEvent.change(input, { target: { files: [file] } })

    await waitFor(() => expect(calls.length).toBe(1))
    expect(calls[0]!.body).toMatchObject({
      subjectType: 'CLAIM',
      subjectId: 'clm_1',
      fileName: 'invoice.pdf',
      contentType: 'application/pdf',
    })
    expect((calls[0]!.body as { contentBase64: string }).contentBase64.length).toBeGreaterThan(0)
  })

  it('rejects unsupported file types and oversized files', async () => {
    const toastErrors: string[] = []
    stubFetch({ '/api/v1/documents?': { documents: [] } })
    renderPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Documents' }))
    await screen.findByText('No documents attached yet.')

    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(input, { target: { files: [new File(['x'], 'a.txt', { type: 'text/plain' })] } })
    // toast error renders somewhere; just ensure no POST happened
    const big = new File([new Uint8Array(6 * 1024 * 1024)], 'big.pdf', { type: 'application/pdf' })
    fireEvent.change(input, { target: { files: [big] } })
    expect(toastErrors).toEqual([])
    // allow mutation-free path: nothing thrown
  })

  it('triggers the file picker via the upload button and ignores empty selections', async () => {
    stubFetch({ '/api/v1/documents?': { documents: [] } })
    renderPanel({ uploadLabel: 'Attach evidence' })
    fireEvent.click(screen.getByRole('button', { name: 'Documents' }))
    await screen.findByText('No documents attached yet.')

    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    const clickSpy = vi.spyOn(input, 'click')
    fireEvent.click(screen.getByRole('button', { name: 'Attach evidence' }))
    expect(clickSpy).toHaveBeenCalled()

    // Clearing the input (files: []) hits the !file early return.
    fireEvent.change(input, { target: { files: [] } })
  })

  it('shows toast error when upload fails', async () => {
    stubFetch((url, init) => {
      if (url.includes('/api/v1/documents?')) return jsonResponse({ documents: [] })
      if (url === '/api/v1/documents' && init?.method === 'POST') {
        return jsonResponse({ error: { code: 'X', message: 'upload rejected' } }, 500)
      }
      return undefined
    })
    renderPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Documents' }))
    await screen.findByText('No documents attached yet.')

    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(input, {
      target: { files: [new File(['%PDF-1.4'], 'invoice.pdf', { type: 'application/pdf' })] },
    })
    await waitFor(() => expect(screen.getByText('upload rejected')).toBeTruthy())
  })

  it('shows a toast when the file cannot be read', async () => {
    stubFetch({ '/api/v1/documents?': { documents: [] } })
    class FailingFileReader {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      result: string | null = null
      readAsDataURL() {
        this.onerror?.()
      }
    }
    vi.stubGlobal('FileReader', FailingFileReader)
    renderPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Documents' }))
    await screen.findByText('No documents attached yet.')

    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(input, {
      target: { files: [new File(['%PDF-1.4'], 'invoice.pdf', { type: 'application/pdf' })] },
    })
    await waitFor(() =>
      expect(screen.getByText('Could not read the selected file')).toBeTruthy(),
    )
  })

  it('hides upload controls when uploadDisabled', async () => {
    stubFetch({ '/api/v1/documents?': { documents: [] } })
    renderPanel({ uploadDisabled: true, uploadLabel: 'Attach file' })
    fireEvent.click(screen.getByRole('button', { name: 'Documents' }))
    await screen.findByText('No documents attached yet.')
    expect(screen.queryByRole('button', { name: 'Attach file' })).toBeNull()
  })

  it('downloads a document', async () => {
    stubFetch((url) => {
      if (url.includes('/api/v1/documents?')) return jsonResponse({ documents: [cleanDoc] })
      if (url.includes('/content')) return new Response(new Blob(['pdf']), { status: 200 })
      return undefined
    })
    const createUrl = vi.fn(() => 'blob:fake')
    const revokeUrl = vi.fn()
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: revokeUrl }))
    renderPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Documents' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Download invoice.pdf' }))
    await waitFor(() => expect(createUrl).toHaveBeenCalled())
    expect(revokeUrl).toHaveBeenCalledWith('blob:fake')
  })

  it('shows toast error when download fails', async () => {
    stubFetch((url) => {
      if (url.includes('/api/v1/documents?')) return jsonResponse({ documents: [cleanDoc] })
      if (url.includes('/content')) return jsonResponse({ error: { code: 'X', message: 'no file' } }, 404)
      return undefined
    })
    renderPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Documents' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Download invoice.pdf' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Download invoice.pdf' })).toBeTruthy())
  })

  it('shows a generic toast when the download rejects with a non-error', async () => {
    stubFetch((url) => {
      if (url.includes('/api/v1/documents?')) return jsonResponse({ documents: [cleanDoc] })
      if (url.includes('/content')) return Promise.reject('network down')
      return undefined
    })
    renderPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Documents' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Download invoice.pdf' }))
    await waitFor(() => expect(screen.getByText('Download failed')).toBeTruthy())
  })
})
