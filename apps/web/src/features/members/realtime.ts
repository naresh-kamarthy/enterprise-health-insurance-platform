// Member-service hosts the member-event Socket.IO endpoint. See
// features/claims/realtime.ts for the dev-vs-production connection strategy.
const isDev = import.meta.env.DEV

export const MEMBER_REALTIME_URL = isDev
  ? (import.meta.env.VITE_MEMBER_SERVICE_URL ?? 'http://localhost:3003')
  : typeof window === 'undefined'
    ? ''
    : window.location.origin

export const MEMBER_SOCKET_PATH = isDev ? undefined : '/member-socket/socket.io'
