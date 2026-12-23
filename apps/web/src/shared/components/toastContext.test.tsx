import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ToastContext, useToast } from './toastContext'

function Consumer() {
  const toast = useToast()
  return <div>{toast ? 'has-toast' : 'no-toast'}</div>
}

afterEach(cleanup)

describe('useToast', () => {
  it('throws outside a ToastProvider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => render(<Consumer />)).toThrow('useToast must be used within a ToastProvider')
    spy.mockRestore()
  })

  it('returns the context value inside a provider', () => {
    const value = {
      showToast: () => {},
      success: () => {},
      error: () => {},
      info: () => {},
      warning: () => {},
    }
    render(
      <ToastContext.Provider value={value}>
        <Consumer />
      </ToastContext.Provider>,
    )
    expect(screen.getByText('has-toast')).toBeTruthy()
  })
})
