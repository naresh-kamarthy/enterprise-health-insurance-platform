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
// BrowserRouter basename mirrors the Vite base so the SPA also works when
// served under a path prefix (e.g. /careshield/ in the deployed image).
const basename = import.meta.env.BASE_URL.replace(/\/+$/, '') || '/'

export default function AppProviders() {
  return (
    <LocalizationProvider dateAdapter={AdapterDayjs}>
      <BrowserRouter basename={basename}>
        <ToastProvider>
          <App />
        </ToastProvider>
      </BrowserRouter>
    </LocalizationProvider>
  )
}
