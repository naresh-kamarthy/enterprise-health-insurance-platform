import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/features/auth/authStore'
import { fetchAuthorizedBlob, fetchAuthorizedJson } from './http'

function stubResponse(init: { ok: boolean; status: number; text?: string; jsonBody?: unknown }) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: init.ok,
    status: init.status,
    text: async () => init.text ?? JSON.stringify(init.jsonBody ?? null),
    json: async () => init.jsonBody ?? {},
    blob: async () => new Blob(['data']),
  }))
}

afterEach(() => {
  vi.unstubAllGlobals()
  useAuthStore.setState({ accessToken: null })
})

describe('fetchAuthorizedJson', () => {
  it('sends the bearer token and returns the parsed body', async () => {
    useAuthStore.setState({ accessToken: 'tok_123' })
    stubResponse({ ok: true, status: 200, jsonBody: { hello: 'world' } })
    const body = await fetchAuthorizedJson('/api/v1/x', { method: 'POST' })
    expect(body).toEqual({ hello: 'world' })
    const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/v1/x')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok_123')
    expect(init.credentials).toBe('include')
  })

  it('omits Authorization when there is no token', async () => {
    stubResponse({ ok: true, status: 200, jsonBody: {} })
    await fetchAuthorizedJson('/api/v1/x')
    const [, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit]
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined()
  })

  it('returns null for empty bodies and throws error.message on failure', async () => {
    stubResponse({ ok: true, status: 200, text: '' })
    expect(await fetchAuthorizedJson('/api/v1/x')).toBeNull()

    stubResponse({
      ok: false,
      status: 400,
      jsonBody: { error: { message: 'Bad input' } },
    })
    await expect(fetchAuthorizedJson('/api/v1/x')).rejects.toThrow('Bad input')

    stubResponse({ ok: false, status: 500, jsonBody: { unrelated: true } })
    await expect(fetchAuthorizedJson('/api/v1/x')).rejects.toThrow('Request failed (500)')

    stubResponse({ ok: false, status: 422, jsonBody: { error: { code: 'VALIDATION' } } })
    await expect(fetchAuthorizedJson('/api/v1/x')).rejects.toThrow('Request failed (422)')

    stubResponse({ ok: false, status: 400, jsonBody: { error: null } })
    await expect(fetchAuthorizedJson('/api/v1/x')).rejects.toThrow('Request failed (400)')
  })
})

describe('fetchAuthorizedBlob', () => {
  it('returns a blob on success', async () => {
    stubResponse({ ok: true, status: 200 })
    const blob = await fetchAuthorizedBlob('/api/v1/documents/d1/content')
    expect(blob).toBeInstanceOf(Blob)
  })

  it('throws the server error message, falling back to status text', async () => {
    stubResponse({
      ok: false,
      status: 403,
      jsonBody: { error: { message: 'Forbidden doc' } },
    })
    // json() is used for error bodies in blob path
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ error: { message: 'Forbidden doc' } }),
    }))
    await expect(fetchAuthorizedBlob('/api/v1/x')).rejects.toThrow('Forbidden doc')

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 502,
      json: async () => { throw new Error('no json') },
    }))
    await expect(fetchAuthorizedBlob('/api/v1/x')).rejects.toThrow('Request failed (502)')

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ error: { code: 'CONFLICT' } }),
    }))
    await expect(fetchAuthorizedBlob('/api/v1/x')).rejects.toThrow('Request failed (409)')

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({}),
    }))
    await expect(fetchAuthorizedBlob('/api/v1/x')).rejects.toThrow('Request failed (400)')
  })
})
