import { rateLimit, type ClientRateLimitInfo, type Options, type Store } from 'express-rate-limit'
import type { Redis } from 'ioredis'
import { env } from '../config/env.ts'
import { getRedis } from './redis.ts'
import { logger } from './logger.ts'

const PREFIX = 'ehim:gw:ratelimit:'

const rateLimited = {
  error: {
    code: 'RATE_LIMITED',
    message: 'Too many requests. Try again later.',
  },
}

/**
 * Distributed rate-limit store backed by Redis so counters are shared across
 * gateway replicas. Falls back to a per-process in-memory map when Redis is
 * unavailable, preserving availability over strict consistency.
 */
export class RedisRateLimitStore implements Store {
  private windowMs = 60_000
  private memory = new Map<string, ClientRateLimitInfo>()

  init(options: Options): void {
    const window = options.windowMs
    this.windowMs = typeof window === 'number' ? window : this.windowMs
  }

  async increment(key: string): Promise<ClientRateLimitInfo> {
    const redis = await getRedis()
    if (redis) {
      try {
        return await this.incrementRedis(redis, key)
      } catch (error) {
        logger.warn({ err: error }, 'Redis rate-limit increment failed; using memory fallback')
      }
    }
    return this.incrementMemory(key)
  }

  private async incrementRedis(redis: Redis, key: string): Promise<ClientRateLimitInfo> {
    const redisKey = PREFIX + key
    const hits = await redis.incr(redisKey)
    if (hits === 1) {
      await redis.pexpire(redisKey, this.windowMs)
    }
    const ttl = await redis.pttl(redisKey)
    return {
      totalHits: hits,
      resetTime: ttl > 0 ? new Date(Date.now() + ttl) : undefined,
    }
  }

  private incrementMemory(key: string): ClientRateLimitInfo {
    const now = Date.now()
    const existing = this.memory.get(key)
    if (!existing || (existing.resetTime && existing.resetTime.getTime() <= now)) {
      const info: ClientRateLimitInfo = {
        totalHits: 1,
        resetTime: new Date(now + this.windowMs),
      }
      this.memory.set(key, info)
      return info
    }
    existing.totalHits += 1
    return existing
  }

  async decrement(key: string): Promise<void> {
    const redis = await getRedis()
    if (redis) {
      try {
        const remaining = await redis.decr(PREFIX + key)
        if (remaining < 0) {
          await redis.del(PREFIX + key)
        }
        return
      } catch {
        // fall through to memory
      }
    }
    const existing = this.memory.get(key)
    if (existing && existing.totalHits > 0) {
      existing.totalHits -= 1
    }
  }

  async resetKey(key: string): Promise<void> {
    const redis = await getRedis()
    if (redis) {
      try {
        await redis.del(PREFIX + key)
      } catch {
        // fall through to memory
      }
    }
    this.memory.delete(key)
  }
}

const store = new RedisRateLimitStore()

// Edge-wide limiter: catches abuse before it reaches any domain service.
// Generous enough for normal SPA usage; strict auth limiter below.
export const edgeRateLimit = rateLimit({
  windowMs: env.EDGE_RATE_LIMIT_WINDOW_MS,
  limit: env.EDGE_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  store,
  skip: (request) => request.path === '/health' || request.path === '/metrics',
  message: rateLimited,
})

// Tighter limit on the authentication surface — credential stuffing and
// brute-force attempts are stopped at the edge in addition to the
// identity-service's own per-route limits.
export const authEdgeRateLimit = rateLimit({
  windowMs: env.EDGE_RATE_LIMIT_WINDOW_MS,
  limit: env.AUTH_EDGE_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  store,
  message: rateLimited,
})
