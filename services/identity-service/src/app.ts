import { randomUUID } from 'node:crypto'
import cookieParser from 'cookie-parser'
import cors from 'cors'
import express, { type NextFunction, type Request, type Response } from 'express'
import helmet from 'helmet'
import { pinoHttp } from 'pino-http'
import { authRouter } from './modules/auth/index.ts'
import { adminRouter } from './modules/admin/admin.routes.ts'
import { env } from './config/env.ts'
import { errorHandler, notFoundHandler } from './platform/http.ts'
import { logger } from './platform/logger.ts'

import { createObservability } from '@ehim/observability'

function createApp() {
  const app = express()

  app.disable('x-powered-by')
  // The api-gateway reverse-proxies all traffic; trust one hop so
  // request.ip reflects the real client (used for session records).
  app.set('trust proxy', 1)
  app.use(helmet())
  app.use(
    cors({
      origin: env.WEB_ORIGIN,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    }),
  )
  app.use(express.json({ limit: '1mb' }))
  app.use(cookieParser())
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

  const observability = createObservability('identity-service')
  app.use(observability.httpMiddleware)
  app.get('/health', (_request, response) => {
    response.status(200).json({ status: 'ok' })
  })
  app.get('/metrics', async (_request, response) => {
    const { body, contentType } = await observability.metrics()
    response.setHeader('content-type', contentType)
    response.send(body)
  })
  app.use('/api/v1/auth', authRouter)
  app.use('/api/v1/admin', adminRouter)
  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}

export const app = createApp()
