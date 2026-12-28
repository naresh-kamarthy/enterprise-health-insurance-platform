import { rateLimit } from 'express-rate-limit'
import { env } from '../../config/env.ts'
import { RedisRateLimitStore } from './auth.redisStore.ts'

const rateLimited = {
  error: {
    code: 'RATE_LIMITED',
    message: 'Too many authentication attempts. Try again later.',
  },
}

export const loginRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.LOGIN_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  store: new RedisRateLimitStore(),
  message: rateLimited,
})

export const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.AUTH_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  store: new RedisRateLimitStore(),
  message: rateLimited,
})

export const passwordResetRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.PASSWORD_RESET_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  store: new RedisRateLimitStore(),
  message: rateLimited,
})
