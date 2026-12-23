import { createServer, type Server as HttpServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import request from 'supertest'
import { io as ioc, type Socket } from 'socket.io-client'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { PlatformEventEnvelope, Principal } from '@ehim/contracts'
import { app } from '../../app.ts'
import { testAccessToken } from '../../test/tokenHelper.ts'
import {
  attachEventInboxRealtime,
  closeEventInboxRealtime,
} from './eventInbox.realtime.ts'
import { buildEventMessageHandler } from './eventInbox.container.ts'

const testPrincipals: Record<string, Principal> = {
  'member@example.com': { subject: 'usr_member_test', roles: ['POLICYHOLDER'], displayName: 'Test Member' },
  'admin@example.com': { subject: 'usr_admin_test', roles: ['PLATFORM_ADMIN'], displayName: 'Test Admin' },
}

async function login(email: string) {
  const principal = testPrincipals[email]
  if (!principal) throw new Error(`Unknown test user: ${email}`)
  return testAccessToken(principal)
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` }
}

let httpServer: HttpServer
let baseUrl: string

beforeAll(async () => {
  httpServer = createServer(app)
  attachEventInboxRealtime(httpServer)
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve))
  const { port } = httpServer.address() as AddressInfo
  baseUrl = `http://127.0.0.1:${port}`
})

afterAll(async () => {
  await closeEventInboxRealtime()
  await new Promise<void>((resolve) => httpServer.close(() => resolve()))
})

function connect(token: string | null): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = ioc(baseUrl, {
      auth: token ? { token } : {},
      transports: ['websocket'],
      reconnection: false,
      timeout: 5000,
    })
    socket.on('connect', () => resolve(socket))
    socket.on('connect_error', (error) => reject(error))
  })
}

function nextEvent<T = unknown>(socket: Socket, event: string, timeoutMs = 5000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${event}`)), timeoutMs)
    socket.once(event, (payload: T) => {
      clearTimeout(timer)
      resolve(payload)
    })
  })
}

describe('member event realtime', () => {
  it('rejects unauthenticated and non-member connections', async () => {
    await expect(connect(null)).rejects.toThrow()
    await expect(connect(await login('admin@example.com'))).rejects.toThrow()
  })

  it('pushes consumed member events to the owning member room', async () => {
    const token = await login('member@example.com')
    const profile = await request(app).get('/api/v1/members/me').set(auth(token))
    expect(profile.status).toBe(200)
    const memberId = profile.body.id as string

    const socket = await connect(token)
    const received = nextEvent<{
      id: string
      type: string
      memberId: string
      coverageId: string | null
    }>(socket, 'member.event')

    const envelope: PlatformEventEnvelope = {
      eventId: 'evt_rt_member_1',
      type: 'claims.claim.decided',
      version: 1,
      occurredAt: '2026-06-01T10:00:00.000Z',
      aggregateId: 'clm_rt_1',
      memberId,
      coverageId: 'cov_rt_1',
      payload: {
        memberId,
        coverageId: 'cov_rt_1',
        claimId: 'clm_rt_1',
        status: 'APPROVED',
      },
    }
    await buildEventMessageHandler()(envelope)

    const event = await received
    expect(event.id).toBe('evt_rt_member_1')
    expect(event.type).toBe('claims.claim.decided')
    expect(event.memberId).toBe(memberId)
    expect(event.coverageId).toBe('cov_rt_1')

    socket.disconnect()
  })

  it('does not deliver events to other members', async () => {
    const memberToken = await login('member@example.com')
    const profile = await request(app).get('/api/v1/members/me').set(auth(memberToken))
    expect(profile.status).toBe(200)

    const socket = await connect(memberToken)
    let delivered = false
    socket.on('member.event', () => {
      delivered = true
    })

    const envelope: PlatformEventEnvelope = {
      eventId: 'evt_rt_other_1',
      type: 'claims.claim.decided',
      version: 1,
      occurredAt: '2026-06-01T10:00:00.000Z',
      aggregateId: 'clm_rt_2',
      memberId: 'mbr_someone_else',
      coverageId: 'cov_rt_2',
      payload: {
        memberId: 'mbr_someone_else',
        coverageId: 'cov_rt_2',
        claimId: 'clm_rt_2',
        status: 'DENIED',
      },
    }
    await buildEventMessageHandler()(envelope)
    await new Promise((resolve) => setTimeout(resolve, 300))

    expect(delivered).toBe(false)
    socket.disconnect()
  })
})
