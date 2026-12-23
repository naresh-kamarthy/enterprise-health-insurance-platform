import type {
  ClientRateLimitInfo,
  Options,
  Store,
} from 'express-rate-limit'
import type { Redis } from 'ioredis'
import { getRedis } from '../../platform/redis.ts'
import { logger } from '../../platform/logger.ts'

const PREFIX = 'ehim:ratelimit:'

/**
 * Distributed rate-limit store backed by Redis so counters are shared across
 * service replicas. Falls back to a per-process in-memory map when Redis is
 * unavailable, preserving availability over strict consistency.
 */
export class RedisRateLimitStore implements Store {
  private windowMs = 15 * 60 * 1000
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
