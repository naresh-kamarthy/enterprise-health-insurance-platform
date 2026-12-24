import { randomUUID } from 'node:crypto'
import cors from 'cors'
import express, { type NextFunction, type Request, type Response } from 'express'
import helmet from 'helmet'
import { pinoHttp } from 'pino-http'
import { env } from './config/env.ts'
import { errorHandler, notFoundHandler } from './platform/http.ts'
import { logger } from './platform/logger.ts'
import { createOpenApiRouter } from './platform/openapi.ts'
import { proxyTo, proxyWebhookRaw } from './platform/proxy.ts'
import { authEdgeRateLimit, edgeRateLimit } from './platform/rateLimit.ts'

export interface GatewayServiceUrls {
  identity: string
  member: string
  provider: string
  product: string
  quote: string
  coverage: string
  claims: string
  payments: string
  finance: string
  agent: string
}

/**
 * Returns the default service URLs for the API Gateway.
 * These URLs are sourced from environment variables defined in the configuration.
 * @returns An object containing the default service URLs.
 */
function defaultServiceUrls(): GatewayServiceUrls {
  return {
    identity: env.IDENTITY_SERVICE_URL,
    member: env.MEMBER_SERVICE_URL,
    provider: env.PROVIDER_SERVICE_URL,
    product: env.PRODUCT_SERVICE_URL,
    quote: env.QUOTE_SERVICE_URL,
    coverage: env.COVERAGE_SERVICE_URL,
    claims: env.CLAIMS_SERVICE_URL,
    payments: env.PAYMENTS_SERVICE_URL,
    finance: env.FINANCE_SERVICE_URL,
    agent: env.AGENT_SERVICE_URL,
  }
}

import { createObservability } from '@ehim/observability'

export function createApp(serviceUrls?: Partial<GatewayServiceUrls>) {
  const app = express()
  const urls = { ...defaultServiceUrls(), ...serviceUrls }

  // Disable the X-Powered-By header to avoid exposing the underlying technology stack.
  app.disable('x-powered-by')

  // Use Helmet to set various HTTP headers for security.
  app.use(helmet())

  // Enable CORS for requests from the specified origin, allowing credentials and specific HTTP methods.
  app.use(
    cors({
      origin: env.WEB_ORIGIN,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    }),
  )

  // Edge rate limiting before any proxying: a generous global ceiling plus a
  // tighter limit on the authentication surface. Counters are shared across
  // replicas via Redis when REDIS_URL is configured.
  app.use(edgeRateLimit)
  app.use('/api/v1/auth', authEdgeRateLimit)

  // Document uploads carry base64 file content; allow a larger body only here.
  app.use('/api/v1/documents', express.json({ limit: '12mb' }))

  // Payment webhooks must keep the exact raw body for signature verification.
  app.use(
    '/api/v1/payments/webhooks',
    express.raw({ type: '*/*', limit: '1mb' }),
    proxyWebhookRaw(urls.payments),
  )

  app.use(express.json({ limit: '1mb' }))

  // Use Pino HTTP logger middleware to log incoming requests and outgoing responses.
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

  // Middleware to set the x-request-id header in the response if the request has an id property.
  app.use((request: Request, response: Response, next: NextFunction) => {
    const requestId = (request as Request & { id?: string | number }).id
    if (requestId !== undefined) {
      response.setHeader('x-request-id', String(requestId))
    }
    next()
  })

  const observability = createObservability('api-gateway')
  app.use(observability.httpMiddleware)
  app.get('/health', (_request, response) => {
    response.status(200).json({ status: 'ok' })
  })
  app.get('/metrics', async (_request, response) => {
    const { body, contentType } = await observability.metrics()
    response.setHeader('content-type', contentType)
    response.send(body)
  })
  app.use('/api/docs', createOpenApiRouter())

  app.use('/api/v1/auth', proxyTo(urls.identity))
  app.use('/api/v1/admin', proxyTo(urls.identity))
  app.use('/api/v1/members', proxyTo(urls.member))
  app.use('/api/v1/providers', proxyTo(urls.provider))
  app.use('/api/v1/products', proxyTo(urls.product))
  app.use('/api/v1/quotes', proxyTo(urls.quote))
  app.use('/api/v1/underwriting', proxyTo(urls.quote))
  app.use('/api/v1/coverage', proxyTo(urls.coverage))
  app.use('/api/v1/prior-authorizations', proxyTo(urls.claims))
  app.use('/api/v1/claims', proxyTo(urls.claims))
  app.use('/api/v1/review', proxyTo(urls.claims))
  app.use('/api/v1/documents', proxyTo(urls.claims))
  app.use('/api/v1/investigations', proxyTo(urls.claims))
  app.use('/api/v1/workflows', proxyTo(urls.claims))
  app.use('/api/v1/payments', proxyTo(urls.payments))
  app.use('/api/v1/finance', proxyTo(urls.finance))
  app.use('/api/v1/agents', proxyTo(urls.agent))

  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}

export const app = createApp()
