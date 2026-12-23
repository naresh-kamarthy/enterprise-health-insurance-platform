import { vi } from 'vitest'

type StubOptions = {
  ok?: boolean
  status?: number
  /** Raw text body; defaults to JSON.stringify(body). */
  text?: string
}

/**
 * Stubs global fetch for `fetchAuthorizedJson`/`fetchAuthorizedBlob` callers.
 * Returns the mock so tests can assert URL/method/body.
 */
export function stubJsonFetch(body: unknown = {}, options: StubOptions = {}) {
  const ok = options.ok ?? true
  const status = options.status ?? (ok ? 200 : 500)
  const text =
    options.text ??
    (typeof body === 'string' ? body : JSON.stringify(body ?? null))
  const fetchMock = vi.fn().mockResolvedValue({
    ok,
    status,
    text: async () => text,
    json: async () => JSON.parse(text),
    blob: async () => new Blob(['stub'], { type: 'application/octet-stream' }),
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

export function lastCall(fetchMock: ReturnType<typeof stubJsonFetch>) {
  const call = vi.mocked(fetchMock).mock.calls.at(-1)
  if (!call) throw new Error('fetch was not called')
  return { url: String(call[0]), init: call[1] as RequestInit }
}
