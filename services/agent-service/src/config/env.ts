import { z } from 'zod'

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3011),
  WEB_ORIGIN: z.url().default('http://localhost:5173'),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_PREVIOUS_ACCESS_SECRET: z.string().min(32).optional(),
  FIELD_ENCRYPTION_KEY: z.string().min(1),
  MONGODB_URI: z.string().min(1).optional(),
  MEMBER_SERVICE_URL: z.url().default('http://localhost:3003'),
  DOWNSTREAM_TIMEOUT_MS: z.coerce.number().int().min(500).max(30000).default(5000),
  MONGODB_DB_NAME: z.string().min(1).default('ehim'),
  MONGODB_SERVER_SELECTION_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(5000),
  KAFKA_BROKERS: z.string().min(1).optional(),
  EVENT_RELAY_INTERVAL_MS: z.coerce.number().int().min(500).max(60000).default(5000),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.url().optional(),
})

export const env = envSchema.parse(process.env)
