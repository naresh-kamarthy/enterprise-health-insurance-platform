import { createServer, type Server as HttpServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { io as ioc, type Socket } from 'socket.io-client'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Principal } from '@ehim/contracts'
import { app } from '../../app.ts'
import { testAccessToken } from '../../test/tokenHelper.ts'
import { attachIntakeRealtime, closeIntakeRealtime } from './intake.realtime.ts'
import { loadAuthorizedIntakeRecord } from './intake.service.ts'
import request from 'supertest'

const testPrincipals: Record<string, Principal> = {
  'member@example.com': { subject: 'usr_member_test', roles: ['POLICYHOLDER'], displayName: 'Test Member' },
  'other@example.com': { subject: 'usr_other_test', roles: ['POLICYHOLDER'], displayName: 'Test Other' },
  'examiner@example.com': { subject: 'usr_examiner_test', roles: ['CLAIMS_ANALYST'], displayName: 'Test Examiner' },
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
  attachIntakeRealtime(httpServer, { loadAuthorized: loadAuthorizedIntakeRecord })
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve))
  const { port } = httpServer.address() as AddressInfo
  baseUrl = `http://127.0.0.1:${port}`
})

afterAll(async () => {
  await closeIntakeRealtime()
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

let claimDay = 0
async function submitClaim(token: string) {
  claimDay += 1
  const day = String(10 + claimDay).padStart(2, '0')
  const response = await request(app)
    .post('/api/v1/claims')
    .set(auth(token))
    .set('Idempotency-Key', `rt-${claimDay}-${Date.now()}`)
    .send({
      coverageId: 'cov_active',
      serviceDateFrom: `2026-11-${day}`,
      serviceDateTo: `2026-11-${String(12 + claimDay).padStart(2, '0')}`,
      claimedAmountPaise: 300000 + claimDay,
    })
  expect(response.status).toBe(201)
  return response.body as { id: string; status: string }
}

describe('intake realtime', () => {
  it('rejects unauthenticated socket connections', async () => {
    await expect(connect(null)).rejects.toThrow()
  })

  it('rejects connections with an invalid token', async () => {
    await expect(connect('not-a-jwt')).rejects.toThrow()
  })

  it('delivers a snapshot on subscribe and live updates on transitions', async () => {
    const memberToken = await login('member@example.com')
    const examinerToken = await login('examiner@example.com')
    const claim = await submitClaim(memberToken)

    const memberSocket = await connect(memberToken)
    const subscribed = nextEvent<{ kind: string; id: string; record: { status: string } }>(
      memberSocket,
      'intake.update',
    )
    memberSocket.emit('subscribe', { kind: 'claim', id: claim.id })
    const snapshot = await subscribed
    expect(snapshot.kind).toBe('claim')
    expect(snapshot.id).toBe(claim.id)
    expect(snapshot.record.status).toBe('RECEIVED')

    const liveUpdate = nextEvent<{ record: { status: string } }>(memberSocket, 'intake.update')
    await request(app)
      .post(`/api/v1/claims/${claim.id}/review/start`)
      .set(auth(examinerToken))
    const update = await liveUpdate
    expect(update.record.status).toBe('UNDER_REVIEW')

    memberSocket.disconnect()
  })

  it('denies subscriptions to records the principal cannot view', async () => {
    const memberToken = await login('member@example.com')
    const otherToken = await login('other@example.com')
    const claim = await submitClaim(memberToken)

    const otherSocket = await connect(otherToken)
    const errorEvent = nextEvent<{ code: string }>(otherSocket, 'intake.error')
    otherSocket.emit('subscribe', { kind: 'claim', id: claim.id })
    const error = await errorEvent
    expect(error.code).toBe('FORBIDDEN')

    otherSocket.disconnect()
  })

  it('allows examiner subscriptions and rejects malformed requests', async () => {
    const memberToken = await login('member@example.com')
    const examinerToken = await login('examiner@example.com')
    const claim = await submitClaim(memberToken)

    const examinerSocket = await connect(examinerToken)
    const snapshot = nextEvent<{ record: { id: string } }>(examinerSocket, 'intake.update')
    examinerSocket.emit('subscribe', { kind: 'claim', id: claim.id })
    expect((await snapshot).record.id).toBe(claim.id)

    const badRequest = nextEvent<{ code: string }>(examinerSocket, 'intake.error')
    examinerSocket.emit('subscribe', { kind: 'bogus', id: claim.id })
    expect((await badRequest).code).toBe('INVALID_SUBSCRIPTION')

    examinerSocket.disconnect()
  })
})
