import { io, type Socket } from 'socket.io-client'

/**
 * Opens an authenticated Socket.IO connection to a domain service.
 * Domain sockets verify the same JWT access token issued by identity-service;
 * REST read APIs remain the recovery path when the socket is unavailable.
 */
export function createServiceSocket(
  serviceUrl: string,
  accessToken: string,
  path?: string,
): Socket {
  return io(serviceUrl, {
    auth: { token: accessToken },
    transports: ['websocket', 'polling'],
    ...(path ? { path } : {}),
  })
}
