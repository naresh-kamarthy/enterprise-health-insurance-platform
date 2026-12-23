import { useAuthStore } from '@/features/auth/authStore'

export async function fetchAuthorizedJson(url: string, init?: RequestInit): Promise<unknown> {
  const token = useAuthStore.getState().accessToken
  const response = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: {
      Accept: 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  })

  const text = await response.text()
  const body = (text ? JSON.parse(text) : null) as unknown
  if (!response.ok) {
    const message =
      typeof body === 'object' && body !== null && 'error' in body
        ? String((body as { error?: { message?: string } }).error?.message ?? `Request failed (${response.status})`)
        : `Request failed (${response.status})`
    throw new Error(message)
  }

  return body
}

export async function fetchAuthorizedBlob(url: string): Promise<Blob> {
  const token = useAuthStore.getState().accessToken
  const response = await fetch(url, {
    credentials: 'include',
    headers: {
      Accept: '*/*',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  })

  if (!response.ok) {
    let message = `Request failed (${response.status})`
    try {
      const body = (await response.json()) as { error?: { message?: string } }
      if (body.error?.message) message = body.error.message
    } catch {
      // Non-JSON error body; keep the status-based message.
    }
    throw new Error(message)
  }

  return response.blob()
}
