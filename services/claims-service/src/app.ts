import { randomUUID } from 'node:crypto'
import cors from 'cors'
import express, { type NextFunction, type Request, type Response } from 'express'
import helmet from 'helmet'
import { pinoHttp } from 'pino-http'
import { claimRouter, priorAuthorizationRouter, reviewRouter } from './modules/intake/index.ts'
import { documentsRouter } from './modules/documents/index.ts'
import { investigationsRouter } from './modules/investigations/index.ts'
import { workflowsRouter } from './modules/workflows/index.ts'
import { env } from './config/env.ts'
import { errorHandler, notFoundHandler } from './platform/http.ts'
import { logger } from './platform/logger.ts'

import { createObservability } from '@ehim/observability'

function createApp() {
  const app = express()

  app.disable('x-powered-by')
  app.use(helmet())
  app.use(
    cors({
      origin: env.WEB_ORIGIN,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    }),
  )
  // Document uploads carry base64 file content; allow a larger body only here.
  app.use('/api/v1/documents', express.json({ limit: '12mb' }))
  app.use(express.json({ limit: '1mb' }))
  app.use(
    pinoHttp({
      logger,
      genReqId: () => randomUUID(),
      serializers: {
        req: (request: Request) => ({
          method: request.method,
          path: request.url?.split('?')[0],
        }),
        res: (response: Response) => ({ statusCode: response.statusCode }),
      },
    }),
  )
  app.use((request: Request, response: Response, next: NextFunction) => {
    const requestId = (request as Request & { id?: string | number }).id
    if (requestId !== undefined) {
      response.setHeader('x-request-id', String(requestId))
    }
    next()
  })

  const observability = createObservability('claims-service')
  app.use(observability.httpMiddleware)
  app.get('/health', (_request, response) => {
    response.status(200).json({ status: 'ok' })
  })
  app.get('/metrics', async (_request, response) => {
    const { body, contentType } = await observability.metrics()
    response.setHeader('content-type', contentType)
    response.send(body)
  })
  app.use('/api/v1/prior-authorizations', priorAuthorizationRouter)
  app.use('/api/v1/claims', claimRouter)
  app.use('/api/v1/review', reviewRouter)
  app.use('/api/v1/documents', documentsRouter)
  app.use('/api/v1/investigations', investigationsRouter)
  app.use('/api/v1/workflows', workflowsRouter)
  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}

export const app = createApp()
