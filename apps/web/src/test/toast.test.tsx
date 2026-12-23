import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useToast } from '@/shared/components/toastContext'
import { renderWithProviders } from './helpers'

function ToastProbe() {
  const toast = useToast()
  return (
    <button
      onClick={() => {
        toast.success('saved ok')
        toast.error('bad news')
        toast.info('fyi info')
        toast.warning('careful')
      }}
    >
      fire toasts
    </button>
  )
}

describe('Toast', () => {
  it('shows all severities and dismisses via the alert close button', async () => {
    renderWithProviders(<ToastProbe />)
    fireEvent.click(screen.getByRole('button', { name: 'fire toasts' }))

    // Each showToast replaces the previous toast; the last one (warning) remains.
    expect(await screen.findByText('careful')).toBeTruthy()

    const alert = screen.getByRole('alert')
    fireEvent.click(alert.querySelector('.MuiAlert-action button') ?? alert)
    expect(screen.queryByText('careful')).toBeNull()
  })
})
