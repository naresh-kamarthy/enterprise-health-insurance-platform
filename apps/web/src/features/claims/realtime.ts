// Claims-service hosts the intake Socket.IO endpoint. In development the
// browser connects to the service port directly; production builds go through
// the same-origin nginx proxy at /claims-socket/ (see apps/web/ehim-app.conf),
// because domain services are not browser-reachable in the cluster.
const isDev = import.meta.env.DEV

export const CLAIMS_REALTIME_URL = isDev
  ? (import.meta.env.VITE_CLAIMS_SERVICE_URL ?? 'http://localhost:3008')
  : typeof window === 'undefined'
    ? ''
    : window.location.origin

export const CLAIMS_SOCKET_PATH = isDev ? undefined : '/claims-socket/socket.io'
