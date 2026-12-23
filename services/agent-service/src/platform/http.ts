import type { ErrorRequestHandler, Request, Response } from 'express'
import { logger } from './logger.ts'

export function notFoundHandler(_request: Request, response: Response) {
  response.status(404).json({
    error: { code: 'NOT_FOUND', message: 'Route not found' },
  })
}

/**
 * Handles errors that occur during request processing and sends appropriate HTTP responses.
 * @param error - The error that occurred.
 */
export const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
  logger.error({ err: error }, 'Unhandled API request error')
  response.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Unexpected server error' },
  })
}
