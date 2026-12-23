import { env } from '../config/env.ts'

const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models'

class GeminiError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GeminiError'
  }
}

export function isGeminiConfigured() {
  return Boolean(env.GEMINI_API_KEY)
}

type GeminiInlineMedia = {
  mimeType: string
  base64Data: string
}

/**
 * Minimal Gemini generateContent call requesting a JSON response. Used for
 * advisory signals only — callers must treat output as untrusted input and
 * never let it drive automated decisions. When `media` is provided the file
 * is sent as an inline part so the model can inspect images/PDFs directly.
 */
export async function generateGeminiJson(
  prompt: string,
  media?: GeminiInlineMedia,
): Promise<unknown> {
  if (!env.GEMINI_API_KEY) {
    throw new GeminiError('GEMINI_API_KEY is not configured')
  }

  const parts: Record<string, unknown>[] = [{ text: prompt }]
  if (media) {
    parts.push({
      inline_data: { mime_type: media.mimeType, data: media.base64Data },
    })
  }

  const response = await fetch(
    `${GEMINI_ENDPOINT}/${env.GEMINI_MODEL}:generateContent`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': env.GEMINI_API_KEY,
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.2,
        },
      }),
      signal: AbortSignal.timeout(env.GEMINI_TIMEOUT_MS),
    },
  )

  if (!response.ok) {
    const body = await response.text().catch(() => '')
    throw new GeminiError(`Gemini request failed: HTTP ${response.status} ${body.slice(0, 200)}`)
  }

  const payload = (await response.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[]
  }
  const text = payload.candidates?.[0]?.content?.parts
    ?.map((part) => part.text ?? '')
    .join('')
  if (!text) {
    throw new GeminiError('Gemini returned no content')
  }

  try {
    return JSON.parse(text) as unknown
  } catch {
    throw new GeminiError('Gemini returned invalid JSON')
  }
}
