import { z } from 'zod'

// Optional integrations treat an empty .env value as "unset" so copied
// .env.example files don't fail validation for features that stay disabled.
const optionalString = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.string().min(1).optional(),
)
const optionalUrl = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.url().optional(),
)

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3008),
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
  COVERAGE_SERVICE_URL: z.url().default('http://localhost:3007'),
  MEMBER_SERVICE_URL: z.url().default('http://localhost:3003'),
  PROVIDER_SERVICE_URL: z.url().default('http://localhost:3004'),
  PRODUCT_SERVICE_URL: z.url().default('http://localhost:3005'),
  CLAIMS_APPROVAL_LIMIT_PAISE: z.coerce.number().int().min(0).default(10_000_000),
  CLAIMS_HIGH_VALUE_SIGNAL_PAISE: z.coerce.number().int().min(0).default(50_000_000),
  CLAIMS_PA_THRESHOLD_SIGNAL_PAISE: z.coerce.number().int().min(0).default(10_000_000),
  CLAIMS_DUPLICATE_SIGNAL_WINDOW_DAYS: z.coerce.number().int().min(1).max(365).default(90),
  CLAIMS_AI_RISK_SIGNAL_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  CLAIMS_AUTO_ADJUDICATION_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  CLAIMS_AUTO_ADJUDICATION_MAX_AMOUNT_PAISE: z.coerce.number().int().min(0).default(5_000_000),
  CLAIMS_AUTO_ADJUDICATION_GEMINI_ASSIST: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  CLAIMS_AUTO_ADJUDICATION_AI_VETO_SCORE: z.coerce.number().min(0).max(100).default(75),
  CLAIMS_WORKFLOW_ENGINE_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  CLAIMS_WORKFLOW_GEMINI_TRIAGE: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  CLAIMS_WORKFLOW_INVESTIGATION_MIN_CONFIDENCE: z.coerce.number().min(0).max(100).default(70),
  GEMINI_API_KEY: optionalString,
  GEMINI_MODEL: z.string().min(1).default('gemini-2.5-flash'),
  GEMINI_TIMEOUT_MS: z.coerce.number().int().min(500).max(30000).default(8000),
  DOWNSTREAM_TIMEOUT_MS: z.coerce.number().int().min(500).max(30000).default(5000),
  DOCUMENT_STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  DOCUMENT_STORAGE_DIR: z.string().min(1).default('./data/documents'),
  DOCUMENT_MAX_UPLOAD_BYTES: z.coerce.number().int().min(1024).max(52_428_800).default(5_242_880),
  DOCUMENT_SCANNER_DRIVER: z.enum(['stub', 'gemini', 'none']).default('stub'),
  S3_BUCKET: optionalString,
  S3_REGION: z.string().min(1).default('us-east-1'),
  S3_ENDPOINT: optionalUrl,
  S3_ACCESS_KEY_ID: optionalString,
  S3_SECRET_ACCESS_KEY: optionalString,
  S3_FORCE_PATH_STYLE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  KAFKA_BROKERS: optionalString,
  EVENT_RELAY_INTERVAL_MS: z.coerce.number().int().min(500).max(60_000).default(5000),
  OTEL_EXPORTER_OTLP_ENDPOINT: optionalUrl,
}).superRefine((value, context) => {
  if (value.DOCUMENT_STORAGE_DRIVER === 's3' && !value.S3_BUCKET) {
    context.addIssue({
      code: 'custom',
      path: ['S3_BUCKET'],
      message: 'S3_BUCKET is required when DOCUMENT_STORAGE_DRIVER=s3',
    })
  }
})

export const env = envSchema.parse(process.env)
