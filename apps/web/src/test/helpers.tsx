import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { PlatformRole } from '@ehim/contracts'
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider'
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs'
import { MemoryRouter } from 'react-router'
import { Suspense } from 'react'
import { afterEach, vi } from 'vitest'
import { useAuthStore } from '@/features/auth/authStore'
import { ToastProvider } from '@/shared/components/Toast'

export function setRole(role: PlatformRole, extraRoles: PlatformRole[] = []) {
  useAuthStore.setState({
    accessToken: 'test-token',
    principal: {
      subject: `usr_${role.toLowerCase()}`,
      roles: [role, ...extraRoles],
      displayName: `Test ${role}`,
      accountStatus: 'ACTIVE',
    },
    isHydrating: false,
  })
}

export function renderWithProviders(ui: React.ReactNode, options?: { initialEntries?: string[] }) {
  return render(
    <LocalizationProvider dateAdapter={AdapterDayjs}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ToastProvider>
          <MemoryRouter initialEntries={options?.initialEntries}>
            <Suspense fallback={null}>{ui}</Suspense>
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>
    </LocalizationProvider>,
  )
}

export async function chooseSelectOption(label: string | RegExp, optionName: string | RegExp) {
  const select = await screen.findByLabelText(label, {}, { timeout: 15000 })
  fireEvent.mouseDown(select)
  const option = await screen.findByRole('option', { name: optionName }, { timeout: 5000 })
  fireEvent.click(option)
}

export async function chooseMuiSelect(label: string, optionName: string | RegExp) {
  const labelEl = await screen.findByText(label, { selector: 'label' })
  const control = labelEl
    .closest('.MuiFormControl-root')
    ?.querySelector('[role="combobox"], .MuiSelect-select')
  if (!control) throw new Error(`No select control found for label "${label}"`)
  fireEvent.mouseDown(control)
  const option = await screen.findByRole('option', { name: optionName }, { timeout: 5000 })
  fireEvent.click(option)
}

type FetchHandler = (url: string, init?: RequestInit) => Response | Promise<Response> | undefined

export function stubFetch(routes: Record<string, unknown> | FetchHandler) {
  const handler: FetchHandler = typeof routes === 'function'
    ? routes
    : (url) => {
        for (const [pattern, body] of Object.entries(routes)) {
          if (url.includes(pattern)) {
            return new Response(JSON.stringify(body), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            })
          }
        }
        return undefined
      }
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const result = await handler(url, init)
    if (result) return result
    return new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: `Unmocked ${url}` } }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    })
  }))
}

export function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  useAuthStore.setState({ accessToken: null, principal: null, isHydrating: false })
})
