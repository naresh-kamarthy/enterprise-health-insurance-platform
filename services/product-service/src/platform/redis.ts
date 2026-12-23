import { Redis } from 'ioredis'
import { env } from '../config/env.ts'
import { logger } from './logger.ts'

let clientPromise: Promise<Redis | null> | null = null

const CATALOG_VERSION_KEY = 'ehim:cache:catalog:version'
const DEFAULT_TTL_SECONDS = 60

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
        logger.warn({ err: error }, 'Redis connection failed; cache disabled')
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
          logger.warn({ err: error }, 'Redis connection failed; cache disabled')
          client.disconnect()
          clientPromise = null
          resolve(null)
        },
      )
    })
  }
  return clientPromise
}

/**
 * Versioned read-through cache for catalogue reads. A single catalog version
 * key is embedded in every cache key; mutations bump it, orphaning stale
 * entries which then expire by TTL. No-op when Redis is unavailable.
 */
export async function cacheGet<T>(namespace: string, parts: string[]): Promise<T | undefined> {
  const redis = await getRedis()
  if (!redis) {
    return undefined
  }
  try {
    const version = await redis.get(CATALOG_VERSION_KEY)
    const raw = await redis.get(`ehim:cache:${namespace}:v${version ?? '0'}:${parts.join(':')}`)
    return raw ? (JSON.parse(raw) as T) : undefined
  } catch (error) {
    logger.warn({ err: error }, 'Cache read failed')
    return undefined
  }
}

export async function cacheSet<T>(namespace: string, parts: string[], value: T, ttlSeconds = DEFAULT_TTL_SECONDS): Promise<void> {
  const redis = await getRedis()
  if (!redis) {
    return
  }
  try {
    const version = await redis.get(CATALOG_VERSION_KEY)
    await redis.set(
      `ehim:cache:${namespace}:v${version ?? '0'}:${parts.join(':')}`,
      JSON.stringify(value),
      'EX',
      ttlSeconds,
    )
  } catch (error) {
    logger.warn({ err: error }, 'Cache write failed')
  }
}

export async function bumpCatalogVersion(): Promise<void> {
  const redis = await getRedis()
  if (!redis) {
    return
  }
  try {
    await redis.incr(CATALOG_VERSION_KEY)
  } catch (error) {
    logger.warn({ err: error }, 'Cache version bump failed')
  }
}

export async function closeRedis(): Promise<void> {
  if (clientPromise) {
    const client = await clientPromise
    client?.disconnect()
    clientPromise = null
  }
}
