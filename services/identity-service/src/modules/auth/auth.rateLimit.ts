import { rateLimit } from 'express-rate-limit'
import { RedisRateLimitStore } from './auth.redisStore.ts'

const rateLimited = {
  error: {
    code: 'RATE_LIMITED',
    message: 'Too many authentication attempts. Try again later.',
  },
}

export const loginRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  store: new RedisRateLimitStore(),
  message: rateLimited,
})

export const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  store: new RedisRateLimitStore(),
  message: rateLimited,
})

export const passwordResetRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  store: new RedisRateLimitStore(),
  message: rateLimited,
})
