import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('mongo infrastructure', () => {
  it('connectMongo throws when MONGODB_URI is not configured', async () => {
    const original = process.env.MONGODB_URI
    delete process.env.MONGODB_URI
    vi.resetModules()
    try {
      const { connectMongo } = await import('./mongo.ts')
      await expect(connectMongo()).rejects.toThrow('MONGODB_URI is required for MongoDB persistence')
    } finally {
      if (original !== undefined) process.env.MONGODB_URI = original
    }
  })

  it('connectMongo connects and disconnectMongo disconnects', async () => {
    vi.resetModules()
    const { connectMongo, disconnectMongo } = await import('./mongo.ts')
    const connection = await connectMongo()
    expect(connection.connection.readyState).toBe(1)
    // Second call reuses the cached connection promise.
    await expect(connectMongo()).resolves.toBe(connection)
    await disconnectMongo()
  })

  it('resets the cached promise when the connection fails', async () => {
    vi.resetModules()
    const mongoose = (await import('mongoose')).default
    const connectSpy = vi
      .spyOn(mongoose, 'connect')
      .mockRejectedValueOnce(new Error('connection refused'))
    const { connectMongo } = await import('./mongo.ts')
    await expect(connectMongo()).rejects.toThrow('connection refused')
    connectSpy.mockRestore()

    // The failed attempt clears the cache, so a retry reaches mongoose again.
    const retrySpy = vi.spyOn(mongoose, 'connect')
    await connectMongo()
    expect(retrySpy).toHaveBeenCalled()
    retrySpy.mockRestore()
  })
})
