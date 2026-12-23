import { Alert, Snackbar, type AlertColor } from '@mui/material'
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { ToastContext, type ToastContextValue } from './toastContext'

interface ToastState {
  id: number
  message: string
  severity: AlertColor
}

let nextToastId = 0

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null)

  const showToast = useCallback((message: string, severity: AlertColor = 'success') => {
    nextToastId += 1
    setToast({ id: nextToastId, message, severity })
  }, [])

  const value = useMemo<ToastContextValue>(
    () => ({
      showToast,
      success: (message) => showToast(message, 'success'),
      error: (message) => showToast(message, 'error'),
      info: (message) => showToast(message, 'info'),
      warning: (message) => showToast(message, 'warning'),
    }),
    [showToast],
  )

  return (
    <ToastContext.Provider value={value}>
      {children}
      <Snackbar
        key={toast?.id ?? 'empty'}
        open={toast !== null}
        autoHideDuration={4000}
        onClose={() => setToast(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <Alert
          severity={toast?.severity ?? 'success'}
          variant="filled"
          onClose={() => setToast(null)}
          sx={{ width: '100%' }}
        >
          {toast?.message}
        </Alert>
      </Snackbar>
    </ToastContext.Provider>
  )
}
