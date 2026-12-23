import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import request from 'supertest'
import { beforeAll, describe, expect, it } from 'vitest'
import { createApp, type GatewayServiceUrls } from './app.ts'

const SERVICE_KEYS: (keyof GatewayServiceUrls)[] = [
  'identity',
  'member',
  'provider',
  'product',
  'quote',
  'coverage',
  'claims',
  'payments',
  'finance',
  'agent',
]

async function listen(server: Server) {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

async function close(server: Server) {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  )
}

async function unusedUrl() {
  const probe = createServer()
  const url = await listen(probe)
  await close(probe)
  return url
}

describe('API gateway', () => {
  let downApp: ReturnType<typeof createApp>
  let downUrl: string

  beforeAll(async () => {
    downUrl = await unusedUrl()
    const downUrls = Object.fromEntries(SERVICE_KEYS.map((key) => [key, downUrl]))
    downApp = createApp(downUrls)
  })

  it('returns a request id header for log correlation', async () => {
    const response = await request(downApp).get('/api/docs/openapi.yaml')

    expect(response.status).toBe(200)
    expect(response.headers['x-request-id']).toBeTruthy()
  })

  it('returns bad gateway when a proxied downstream is unavailable', async () => {
    const response = await request(downApp).get('/api/v1/members/me')

    expect(response.status).toBe(502)
    expect(response.body.error.code).toBe('BAD_GATEWAY')
  })

  it('forwards the Idempotency-Key header on proxied requests', async () => {
    const received: string[] = []
    const coverageStub = createServer((req, res) => {
      received.push(String(req.headers['idempotency-key'] ?? ''))
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end('{"ok":true}')
    })
    const coverageUrl = await listen(coverageStub)
    const proxyApp = createApp({
      ...Object.fromEntries(SERVICE_KEYS.map((key) => [key, downUrl])),
      coverage: coverageUrl,
    })

    const response = await request(proxyApp)
      .post('/api/v1/coverage/enrollments')
      .set('content-type', 'application/json')
      .set('idempotency-key', 'idem_test_12345678')
      .send({ quoteId: 'quo_1', consents: [] })

    expect(response.status).toBe(200)
    expect(received).toEqual(['idem_test_12345678'])

    await close(coverageStub)
  })

  it('serves the OpenAPI spec at /api/docs/openapi.yaml', async () => {
    const response = await request(downApp).get('/api/docs/openapi.yaml')

    expect(response.status).toBe(200)
    expect(response.headers['content-type']).toContain('yaml')
    expect(response.text).toContain('openapi: 3.1.0')
    expect(response.text).toContain('Enterprise Health Insurance Platform API')
  })

  it('serves a Swagger UI page at /api/docs', async () => {
    const response = await request(downApp).get('/api/docs')

    expect(response.status).toBe(200)
    expect(response.headers['content-type']).toContain('html')
    expect(response.text).toContain('swagger-ui')
    expect(response.headers['content-security-policy']).toContain("script-src 'self' https://cdn.jsdelivr.net")

    const init = await request(downApp).get('/api/docs/swagger-init.js')
    expect(init.status).toBe(200)
    expect(init.text).toContain('/api/docs/openapi.yaml')
  })

  it('uses a stable not-found error shape', async () => {
    const response = await request(downApp).get('/not-a-route')

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('NOT_FOUND')
  })
})
