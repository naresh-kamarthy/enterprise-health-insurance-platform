import pino from 'pino'
import { env } from '../config/env.ts'

/**
 * Create a Pino logger instance with the specified log level and redaction settings.
 * The logger will redact sensitive information from the request headers, such as authorization and cookie headers.
 */
export const logger = pino({
  level: env.LOG_LEVEL,
  redact: {
    paths: ['req.headers.authorization', 'req.headers.cookie'],
    remove: true,
  },
})
