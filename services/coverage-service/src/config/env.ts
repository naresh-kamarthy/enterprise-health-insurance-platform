import { z } from 'zod'

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3007),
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
  QUOTE_SERVICE_URL: z.url().default('http://localhost:3006'),
  MEMBER_SERVICE_URL: z.url().default('http://localhost:3003'),
  CLAIMS_SERVICE_URL: z.url().default('http://localhost:3008'),
  DOWNSTREAM_TIMEOUT_MS: z.coerce.number().int().min(500).max(30000).default(5000),
  COVERAGE_TERM_MONTHS: z.coerce.number().int().min(1).max(120).default(12),
  RENEWAL_GRACE_DAYS: z.coerce.number().int().min(0).max(365).default(30),
  RENEWAL_NOTICE_INTERVAL_MS: z.coerce.number().int().min(60_000).max(86_400_000).default(3_600_000),
  KAFKA_BROKERS: z.string().min(1).optional(),
  EVENT_RELAY_INTERVAL_MS: z.coerce.number().int().min(500).max(60_000).default(5000),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.url().optional(),
})

export const env = envSchema.parse(process.env)
