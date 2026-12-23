import { afterEach, describe, expect, it, vi } from 'vitest'
import { io } from 'socket.io-client'
import { createServiceSocket } from './realtime'

vi.mock('socket.io-client', () => ({
  io: vi.fn(() => ({ mock: 'socket' })),
}))

afterEach(() => {
  vi.clearAllMocks()
})

describe('createServiceSocket', () => {
  it('connects with the access token and websocket-first transports', () => {
    const socket = createServiceSocket('http://localhost:3008', 'jwt-token')
    expect(socket).toEqual({ mock: 'socket' })
    expect(io).toHaveBeenCalledWith('http://localhost:3008', {
      auth: { token: 'jwt-token' },
      transports: ['websocket', 'polling'],
    })
  })
})
