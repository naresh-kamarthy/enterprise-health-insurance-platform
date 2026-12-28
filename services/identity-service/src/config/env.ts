import { z } from 'zod'

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3002),
  WEB_ORIGIN: z.url().default('http://localhost:5173'),
  // Optional path prefix the SPA is served under (e.g. /careshield). Used
  // only when building emailed links — WEB_ORIGIN stays a bare origin for CORS.
  WEB_BASE_PATH: z
    .string()
    .default('')
    .transform((value) => {
      const trimmed = value.replace(/\/+$/, '')
      if (!trimmed) return ''
      return trimmed.startsWith('/') ? trimmed : `/${trimmed}`
    }),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_PREVIOUS_ACCESS_SECRET: z.string().min(32).optional(),
  FIELD_ENCRYPTION_KEY: z.string().min(1),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  REFRESH_TOKEN_TTL_SECONDS: z.coerce.number().int().min(3600).max(2_592_000).default(604_800),
  MFA_CHALLENGE_TTL_SECONDS: z.coerce.number().int().min(60).max(900).default(300),
  PASSWORD_RESET_TOKEN_TTL_SECONDS: z.coerce.number().int().min(300).max(86_400).default(3600),
  EMAIL_VERIFICATION_CODE_TTL_SECONDS: z.coerce.number().int().min(300).max(86_400).default(600),
  SMTP_URL: z.url().optional(),
  MAIL_FROM: z.string().min(1).default('CareShield <no-reply@careshield.local>'),
  AUTH_COOKIE_NAME: z.string().min(1).default('ehim_refresh'),
  AUTH_COOKIE_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  // Auth endpoint rate limits (requests per 15-minute window per client IP).
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(30),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(120),
  PASSWORD_RESET_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(30),
  MONGODB_URI: z.string().min(1).optional(),
  REDIS_URL: z.url().optional(),
  MONGODB_DB_NAME: z.string().min(1).default('ehim'),
  MONGODB_SERVER_SELECTION_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(5000),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.url().optional(),
})

export const env = envSchema.parse(process.env)
