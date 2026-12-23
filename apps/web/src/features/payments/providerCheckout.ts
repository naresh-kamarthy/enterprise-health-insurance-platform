const scriptCache = new Map<string, Promise<void>>()

function loadScript(src: string): Promise<void> {
  const cached = scriptCache.get(src)
  if (cached) return cached
  const promise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = src
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => {
      scriptCache.delete(src)
      reject(new Error(`Failed to load payment script: ${src}`))
    }
    document.head.appendChild(script)
  })
  scriptCache.set(src, promise)
  return promise
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open(): void }
  }
}

export type RazorpayCheckoutResponse = {
  razorpay_order_id: string
  razorpay_payment_id: string
  razorpay_signature: string
}

type RazorpayCheckoutOptions = {
  publicKey: string
  orderId: string
  amountPaise: number
  name: string
  description: string
  onSuccess: (response: RazorpayCheckoutResponse) => void
  onDismiss?: (() => void) | undefined
}

export async function openRazorpayCheckout(options: RazorpayCheckoutOptions) {
  await loadScript('https://checkout.razorpay.com/v1/checkout.js')
  const Razorpay = window.Razorpay
  if (!Razorpay) throw new Error('Razorpay checkout is unavailable')
  const checkout = new Razorpay({
    key: options.publicKey,
    amount: options.amountPaise,
    currency: 'INR',
    name: options.name,
    description: options.description,
    order_id: options.orderId,
    handler: options.onSuccess,
    modal: { ondismiss: options.onDismiss },
    theme: { color: '#0f766e' },
  })
  checkout.open()
}
