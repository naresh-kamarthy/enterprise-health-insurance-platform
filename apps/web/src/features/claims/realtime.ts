// Claims-service hosts the intake Socket.IO endpoint. The API gateway only
// proxies HTTP, so the browser connects to the service origin directly in
// development; production deployments should route /socket.io through the
// edge (e.g. ingress WebSocket support).
export const CLAIMS_REALTIME_URL =
  import.meta.env.VITE_CLAIMS_SERVICE_URL ?? 'http://localhost:3008'
