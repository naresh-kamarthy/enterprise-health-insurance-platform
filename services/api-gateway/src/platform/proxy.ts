import type { Request, Response } from 'express'
import { env } from '../config/env.ts'
import { logger } from './logger.ts'

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'content-encoding',
  'content-length',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
])

const FORWARDED_REQUEST_HEADERS = [
  'authorization',
  'cookie',
  'content-type',
  'accept',
  'user-agent',
  'idempotency-key',
]

/**
 * Forwards the headers from the upstream response to the Express response, excluding hop-by-hop headers.
 * @param upstream - The upstream response object.
 * @param response - The Express response object.
 */
function forwardUpstreamResponse(upstream: globalThis.Response, response: Response) {
  upstream.headers.forEach((value, key) => {
    const lower = key.toLowerCase()
    if (!HOP_BY_HOP_HEADERS.has(lower) && lower !== 'set-cookie') {
      response.setHeader(key, value)
    }
  })
  for (const cookie of upstream.headers.getSetCookie()) {
    response.append('set-cookie', cookie)
  }
}

/**
 * Handles upstream service unavailability and sends a 502 Bad Gateway response.
 * @param response - The Express response object.
 * @param target - The base URL of the upstream service.
 * @param path - The requested path.
 * @param error - The error that occurred.
 */
function upstreamUnavailable(response: Response, target: string, path: string, error: unknown) {
  logger.warn({ err: error, target, path }, 'Upstream service unavailable')
  response.status(502).json({
    error: { code: 'BAD_GATEWAY', message: 'Upstream service is unavailable' },
  })
}

/**
 * Middleware to proxy requests to a specified target URL.
 * @param target - The base URL of the upstream service to which requests will be proxied.
 * @returns An Express middleware function that handles the proxying of requests.
 */
export function proxyTo(target: string) {
  const base = target.replace(/\/+$/, '')

  return async (request: Request, response: Response) => {
    const url = `${base}${request.originalUrl}`
    const headers: Record<string, string> = {}

    for (const name of FORWARDED_REQUEST_HEADERS) {
      const value = request.headers[name]
      if (typeof value === 'string') headers[name] = value
    }

    const hasBody = !['GET', 'HEAD'].includes(request.method)

    try {
      const upstream = await fetch(url, {
        method: request.method,
        headers,
        body: hasBody ? JSON.stringify(request.body ?? {}) : null,
        redirect: 'manual',
        signal: AbortSignal.timeout(env.GATEWAY_PROXY_TIMEOUT_MS),
      })

      forwardUpstreamResponse(upstream, response)
      response.status(upstream.status).send(Buffer.from(await upstream.arrayBuffer()))
    } catch (error) {
      upstreamUnavailable(response, base, request.originalUrl, error)
    }
  }
}

const WEBHOOK_SIGNATURE_HEADERS = ['content-type', 'x-razorpay-signature']

/**
 * Proxies payment-provider webhooks with the raw request body intact —
 * providers sign the exact bytes they sent, so the body must not be
 * re-serialized as JSON.
 */
export function proxyWebhookRaw(target: string) {
  const base = target.replace(/\/+$/, '')

  return async (request: Request, response: Response) => {
    const url = `${base}${request.originalUrl}`
    const headers: Record<string, string> = {}

    for (const name of WEBHOOK_SIGNATURE_HEADERS) {
      const value = request.headers[name]
      if (typeof value === 'string') headers[name] = value
    }

    const body = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0)

    try {
      const upstream = await fetch(url, {
        method: request.method,
        headers,
        body:
          request.method === 'GET' || request.method === 'HEAD' || body.length === 0
            ? null
            : new Uint8Array(body),
        redirect: 'manual',
        signal: AbortSignal.timeout(env.GATEWAY_PROXY_TIMEOUT_MS),
      })

      forwardUpstreamResponse(upstream, response)
      response.status(upstream.status).send(Buffer.from(await upstream.arrayBuffer()))
    } catch (error) {
      upstreamUnavailable(response, base, request.originalUrl, error)
    }
  }
}

