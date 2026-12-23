import type { Server as HttpServer } from 'node:http'
import { Server, type Socket } from 'socket.io'
import type { Principal } from '@ehim/contracts'
import { env } from '../../config/env.ts'
import { verifyAccessToken } from '../../platform/auth.ts'
import { logger } from '../../platform/logger.ts'

export type IntakeKind = 'claim' | 'priorAuthorization'

interface IntakeRealtimeDeps {
  /**
   * Loads the record and verifies the principal may view it (same rules as
   * the REST read endpoints). Returns the serialized record or undefined.
   */
  loadAuthorized(
    kind: IntakeKind,
    id: string,
    principal: Principal,
    accessToken: string,
  ): Promise<unknown>
}

let io: Server | null = null

/**
 * Returns the socket.io room name for the given intake kind and ID.
 */
function roomFor(kind: IntakeKind, id: string) {
  return `${kind}:${id}`
}

/** * Publishes an intake update to all subscribers of the given kind and ID.
 */
export function publishIntakeUpdate(
  kind: IntakeKind,
  id: string,
  record: unknown,
) {
  io?.to(roomFor(kind, id)).emit('intake.update', { kind, id, record })
}

/** * Attaches the intake realtime server to the given HTTP server.
 * @param httpServer - The HTTP server to attach to.
 * @param deps - The dependencies for the intake realtime server.
 * @returns The socket.io server instance.
 */
export function attachIntakeRealtime(
  httpServer: HttpServer,
  deps: IntakeRealtimeDeps,
): Server {
  io = new Server(httpServer, {
    cors: { origin: env.WEB_ORIGIN, credentials: true },
  })

  io.use(async (socket: Socket, next) => {
    const token = socket.handshake.auth?.token
    if (typeof token !== 'string' || token.length === 0) {
      next(new Error('UNAUTHORIZED'))
      return
    }
    const principal = await verifyAccessToken(token)
    if (!principal) {
      next(new Error('UNAUTHORIZED'))
      return
    }
    socket.data.principal = principal
    socket.data.accessToken = token
    next()
  })

  io.on('connection', (socket: Socket) => {
    socket.on(
      'subscribe',
      async (
        request: { kind?: unknown; id?: unknown },
        ack?: (result: { ok: boolean; code?: string }) => void,
      ) => {
        const kind = request?.kind
        const id = request?.id
        const principal = socket.data.principal as Principal | undefined
        const accessToken = socket.data.accessToken as string | undefined
        if (
          !principal ||
          !accessToken ||
          (kind !== 'claim' && kind !== 'priorAuthorization') ||
          typeof id !== 'string' ||
          id.length === 0
        ) {
          socket.emit('intake.error', { code: 'INVALID_SUBSCRIPTION' })
          ack?.({ ok: false, code: 'INVALID_SUBSCRIPTION' })
          return
        }

        try {
          const record = await deps.loadAuthorized(kind, id, principal, accessToken)
          if (record === undefined) {
            socket.emit('intake.error', { kind, id, code: 'FORBIDDEN' })
            ack?.({ ok: false, code: 'FORBIDDEN' })
            return
          }
          await socket.join(roomFor(kind, id))
          // Emit the current record so late joiners recover state without
          // waiting for the next transition (REST remains the fallback).
          socket.emit('intake.update', { kind, id, record })
          ack?.({ ok: true })
        } catch (error) {
          logger.warn({ err: error, kind, id }, 'intake subscription failed')
          socket.emit('intake.error', { kind, id, code: 'SUBSCRIPTION_FAILED' })
          ack?.({ ok: false, code: 'SUBSCRIPTION_FAILED' })
        }
      },
    )
  })

  logger.info({ path: '/socket.io' }, 'Intake realtime server attached')
  return io
}

/** * Closes the intake realtime server if it is running. */
export async function closeIntakeRealtime() {
  if (io) {
    await io.close()
    io = null
  }
}
