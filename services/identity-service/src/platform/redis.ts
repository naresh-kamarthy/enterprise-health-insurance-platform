import { Redis } from 'ioredis'
import { env } from '../config/env.ts'
import { logger } from './logger.ts'

let clientPromise: Promise<Redis | null> | null = null

/**
 * Lazily connects to Redis when REDIS_URL is configured. Returns null when
 * Redis is not configured or unreachable so callers can fall back gracefully.
 * Redis is used only for ephemeral data (rate-limit counters, short-lived
 * caches); authoritative state stays in MongoDB.
 */
export function getRedis(): Promise<Redis | null> {
  if (!env.REDIS_URL) {
    return Promise.resolve(null)
  }
  if (!clientPromise) {
    clientPromise = new Promise<Redis | null>((resolve) => {
      const client = new Redis(env.REDIS_URL!, {
        maxRetriesPerRequest: 2,
        connectTimeout: 3000,
        lazyConnect: true,
      })
      client.once('error', (error) => {
        logger.warn({ err: error }, 'Redis connection failed; falling back to in-memory state')
        client.disconnect()
        clientPromise = null
        resolve(null)
      })
      client.connect().then(
        () => {
          logger.info('Redis connected')
          resolve(client)
        },
        (error) => {
          logger.warn({ err: error }, 'Redis connection failed; falling back to in-memory state')
          client.disconnect()
          clientPromise = null
          resolve(null)
        },
      )
    })
  }
  return clientPromise
}

export async function closeRedis(): Promise<void> {
  if (clientPromise) {
    const client = await clientPromise
    client?.disconnect()
    clientPromise = null
  }
}
