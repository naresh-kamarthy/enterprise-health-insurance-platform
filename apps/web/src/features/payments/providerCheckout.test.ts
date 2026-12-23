import { afterEach, describe, expect, it, vi } from 'vitest'

type FakeRazorpay = {
  options: Record<string, unknown>
  opened: boolean
  open(): void
}

const instances: FakeRazorpay[] = []

async function importCheckout() {
  vi.resetModules()
  return import('./providerCheckout.ts')
}

function lastAppendedScript(): HTMLScriptElement {
  const scripts = document.head.querySelectorAll(
    'script[src="https://checkout.razorpay.com/v1/checkout.js"]',
  )
  return scripts[scripts.length - 1] as HTMLScriptElement
}

function checkoutOptions(overrides: Record<string, unknown> = {}) {
  return {
    publicKey: 'rzp_test_key',
    orderId: 'order_123',
    amountPaise: 194700,
    name: 'EHIM',
    description: 'Premium',
    onSuccess: vi.fn(),
    ...overrides,
  }
}

function installFakeRazorpay() {
  window.Razorpay = class {
    options: Record<string, unknown>
    opened = false
    constructor(options: Record<string, unknown>) {
      this.options = options
      instances.push(this as FakeRazorpay)
    }
    open() {
      this.opened = true
    }
  }
}

afterEach(() => {
  delete window.Razorpay
  instances.length = 0
  document.head
    .querySelectorAll('script[src*="razorpay"]')
    .forEach((s) => s.remove())
})

describe('openRazorpayCheckout', () => {
  it('loads the script, opens Razorpay with mapped options, and caches the script', async () => {
    const { openRazorpayCheckout } = await importCheckout()
    installFakeRazorpay()

    const appendSpy = vi.spyOn(document.head, 'appendChild')
    const onSuccess = vi.fn()
    const promise = openRazorpayCheckout(checkoutOptions({ onSuccess }))
    const script = lastAppendedScript()
    expect(script.async).toBe(true)
    script.onload?.(new Event('load'))
    await promise

    // second call reuses the cached script promise — no new <script> appended
    const scriptCount = appendSpy.mock.calls.length
    await openRazorpayCheckout(checkoutOptions())
    expect(appendSpy.mock.calls.length).toBe(scriptCount)

    expect(instances).toHaveLength(2)
    expect(instances[0]?.opened).toBe(true)
    expect(instances[0]?.options).toMatchObject({
      key: 'rzp_test_key',
      amount: 194700,
      currency: 'INR',
      name: 'EHIM',
      description: 'Premium',
      order_id: 'order_123',
      handler: onSuccess,
      theme: { color: '#0f766e' },
    })
    appendSpy.mockRestore()
  })

  it('rejects when the script fails to load and clears the cache for retry', async () => {
    const { openRazorpayCheckout } = await importCheckout()
    const first = openRazorpayCheckout(checkoutOptions())
    const script = lastAppendedScript()
    script.onerror?.(new Event('error'))
    await expect(first).rejects.toThrow('Failed to load payment script')

    // cache cleared → retry appends a fresh script element
    const retry = openRazorpayCheckout(checkoutOptions())
    expect(lastAppendedScript()).not.toBe(script)
    lastAppendedScript().onload?.(new Event('load'))
    await expect(retry).rejects.toThrow('Razorpay checkout is unavailable')
  })

  it('throws when Razorpay is unavailable after the script loads', async () => {
    const { openRazorpayCheckout } = await importCheckout()
    const promise = openRazorpayCheckout(checkoutOptions())
    lastAppendedScript().onload?.(new Event('load'))
    await expect(promise).rejects.toThrow('Razorpay checkout is unavailable')
  })
})
