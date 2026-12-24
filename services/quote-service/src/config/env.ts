import { z } from 'zod'

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3006),
  WEB_ORIGIN: z.url().default('http://localhost:5173'),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_PREVIOUS_ACCESS_SECRET: z.string().min(32).optional(),
  FIELD_ENCRYPTION_KEY: z.string().min(1),
  MONGODB_URI: z.string().min(1).optional(),
  MONGODB_DB_NAME: z.string().min(1).default('ehim'),
  MONGODB_SERVER_SELECTION_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(5000),
  MEMBER_SERVICE_URL: z.url().default('http://localhost:3003'),
  PRODUCT_SERVICE_URL: z.url().default('http://localhost:3005'),
  AGENT_SERVICE_URL: z.url().default('http://localhost:3011'),
  QUOTE_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(15),
  UNDERWRITING_REFERRAL_THRESHOLD_PAISE: z.coerce.number().int().min(0).default(5_000_000),
  DOWNSTREAM_TIMEOUT_MS: z.coerce.number().int().min(500).max(30000).default(5000),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.url().optional(),
})

export const env = envSchema.parse(process.env)
