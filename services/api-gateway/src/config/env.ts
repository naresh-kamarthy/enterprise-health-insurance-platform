import { z } from 'zod'

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3001),
  WEB_ORIGIN: z.url().default('http://localhost:5173'),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  IDENTITY_SERVICE_URL: z.url().default('http://localhost:3002'),
  MEMBER_SERVICE_URL: z.url().default('http://localhost:3003'),
  PROVIDER_SERVICE_URL: z.url().default('http://localhost:3004'),
  PRODUCT_SERVICE_URL: z.url().default('http://localhost:3005'),
  QUOTE_SERVICE_URL: z.url().default('http://localhost:3006'),
  COVERAGE_SERVICE_URL: z.url().default('http://localhost:3007'),
  CLAIMS_SERVICE_URL: z.url().default('http://localhost:3008'),
  PAYMENTS_SERVICE_URL: z.url().default('http://localhost:3009'),
  FINANCE_SERVICE_URL: z.url().default('http://localhost:3010'),
  AGENT_SERVICE_URL: z.url().default('http://localhost:3011'),
  GATEWAY_PROXY_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(120_000)
    .default(30_000),
  // Optional TLS termination at the edge. When both are set the gateway
  // serves HTTPS directly; in Kubernetes/ingress deployments TLS is normally
  // terminated upstream and these stay unset.
  TLS_CERT_PATH: z.string().min(1).optional(),
  TLS_KEY_PATH: z.string().min(1).optional(),
  // Optional Redis for the distributed edge rate limiter. When unset the
  // gateway falls back to per-process in-memory counters.
  REDIS_URL: z.url().optional(),
  EDGE_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60_000),
  EDGE_RATE_LIMIT_MAX: z.coerce.number().int().min(10).default(600),
  AUTH_EDGE_RATE_LIMIT_MAX: z.coerce.number().int().min(10).default(120),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.url().optional(),
})

export const env = envSchema.parse(process.env)
