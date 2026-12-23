import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs'
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider'
import { BrowserRouter } from 'react-router'
import App from './App'
import { ToastProvider } from '@/shared/components/Toast'

/**
 * Loaded lazily from `main.tsx` so the date-picker stack (dayjs +
 * @mui/x-date-pickers) stays out of the entry chunk. Nothing renders until
 * this resolves, so the router and toast context live inside the boundary.
 */
export default function AppProviders() {
  return (
    <LocalizationProvider dateAdapter={AdapterDayjs}>
      <BrowserRouter>
        <ToastProvider>
          <App />
        </ToastProvider>
      </BrowserRouter>
    </LocalizationProvider>
  )
}
