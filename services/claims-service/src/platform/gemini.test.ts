import { afterEach, describe, expect, it, vi } from 'vitest'

async function importGemini(apiKey: string | undefined) {
  vi.resetModules()
  if (apiKey === undefined) {
    delete process.env.GEMINI_API_KEY
  } else {
    process.env.GEMINI_API_KEY = apiKey
  }
  return import('./gemini.ts')
}

function stubFetchResponse(init: { ok: boolean; status: number; body?: unknown; text?: string }) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: init.ok,
      status: init.status,
      json: () => Promise.resolve(init.body),
      text: () => Promise.resolve(init.text ?? ''),
    }),
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('gemini platform client', () => {
  it('reports configuration state', async () => {
    const unconfigured = await importGemini(undefined)
    expect(unconfigured.isGeminiConfigured()).toBe(false)
    const configured = await importGemini('test-key')
    expect(configured.isGeminiConfigured()).toBe(true)
  })

  it('throws when GEMINI_API_KEY is not configured', async () => {
    const { generateGeminiJson } = await importGemini(undefined)
    await expect(generateGeminiJson('prompt')).rejects.toThrow(
      'GEMINI_API_KEY is not configured',
    )
  })

  it('throws GeminiError on non-ok responses', async () => {
    const { generateGeminiJson } = await importGemini('test-key')
    stubFetchResponse({ ok: false, status: 429, text: 'rate limited' })
    await expect(generateGeminiJson('prompt')).rejects.toThrow(
      'Gemini request failed: HTTP 429 rate limited',
    )
  })

  it('throws when Gemini returns no content', async () => {
    const { generateGeminiJson } = await importGemini('test-key')
    stubFetchResponse({ ok: true, status: 200, body: { candidates: [] } })
    await expect(generateGeminiJson('prompt')).rejects.toThrow('Gemini returned no content')
  })

  it('throws when Gemini returns invalid JSON', async () => {
    const { generateGeminiJson } = await importGemini('test-key')
    stubFetchResponse({
      ok: true,
      status: 200,
      body: { candidates: [{ content: { parts: [{ text: 'not json' }] } }] },
    })
    await expect(generateGeminiJson('prompt')).rejects.toThrow('Gemini returned invalid JSON')
  })

  it('returns parsed JSON and sends media as an inline part', async () => {
    const { generateGeminiJson } = await importGemini('test-key')
    stubFetchResponse({
      ok: true,
      status: 200,
      body: { candidates: [{ content: { parts: [{ text: '{"score": 0.5}' }] } }] },
    })
    const result = await generateGeminiJson('prompt', {
      mimeType: 'application/pdf',
      base64Data: 'aGVsbG8=',
    })
    expect(result).toEqual({ score: 0.5 })

    const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit]
    expect(url).toContain('generateContent')
    expect(init.method).toBe('POST')
    const sent = JSON.parse(init.body as string) as {
      contents: { parts: Record<string, unknown>[] }[]
    }
    expect(sent.contents[0]?.parts).toEqual([
      { text: 'prompt' },
      { inline_data: { mime_type: 'application/pdf', data: 'aGVsbG8=' } },
    ])
  })
})
