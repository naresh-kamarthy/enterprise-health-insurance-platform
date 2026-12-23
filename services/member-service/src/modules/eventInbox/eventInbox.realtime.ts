import type { Server as HttpServer } from 'node:http'
import { Server } from 'socket.io'
import { env } from '../../config/env.ts'
import { verifyAccessToken } from '../../platform/auth.ts'
import { logger } from '../../platform/logger.ts'
import { membersRepository } from '../members/index.ts'
import type { MemberEventRecord } from './eventInbox.types.ts'

let io: Server | null = null

function roomFor(memberId: string) {
  return `member:${memberId}`
}

/**
 * Publishes a consumed platform event to the owning member's realtime room.
 * Payload matches the MemberEvent contract returned by
 * GET /api/v1/members/me/events (the REST read API remains the recovery path).
 */
export function publishMemberEvent(record: MemberEventRecord) {
  io?.to(roomFor(record.memberId)).emit('member.event', {
    id: record.id,
    type: record.type,
    aggregateId: record.aggregateId,
    memberId: record.memberId,
    coverageId: record.coverageId,
    occurredAt: record.occurredAt.toISOString(),
    receivedAt: record.receivedAt.toISOString(),
  })
}

export function attachEventInboxRealtime(httpServer: HttpServer): Server {
  io = new Server(httpServer, {
    cors: { origin: env.WEB_ORIGIN, credentials: true },
  })

  io.use(async (socket, next) => {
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
    const member = await membersRepository.findMemberByUserId(principal.subject)
    if (!member) {
      next(new Error('NO_MEMBER_PROFILE'))
      return
    }
    socket.data.memberId = member.id
    next()
  })

  io.on('connection', (socket) => {
    const memberId = socket.data.memberId as string
    void socket.join(roomFor(memberId))
    logger.debug({ memberId }, 'member realtime client connected')
  })

  logger.info({ path: '/socket.io' }, 'Member event realtime server attached')
  return io
}

export async function closeEventInboxRealtime() {
  if (io) {
    await io.close()
    io = null
  }
}
