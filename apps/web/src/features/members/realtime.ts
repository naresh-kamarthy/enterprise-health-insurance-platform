// Member-service hosts the member-event Socket.IO endpoint (see
// features/claims/realtime.ts for why the browser connects directly).
export const MEMBER_REALTIME_URL =
  import.meta.env.VITE_MEMBER_SERVICE_URL ?? 'http://localhost:3003'
