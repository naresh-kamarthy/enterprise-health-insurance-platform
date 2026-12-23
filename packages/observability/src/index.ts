import { Counter, Histogram, Registry, collectDefaultMetrics } from '@prometheus-io/client'

export { initTelemetry, shutdownTelemetry } from './otel.ts'

export interface ObservabilityRequest {
  method: string
  originalUrl?: string
  baseUrl?: string
  path?: string
  route?: { path?: string } | undefined
}

export interface ObservabilityResponse {
  statusCode: number
  once(event: 'finish', listener: () => void): unknown
}

export type ObservabilityNext = () => void

export interface ServiceObservability {
  readonly serviceName: string
  readonly registry: Registry
  /** Express middleware: records request count + latency on response finish. */
  readonly httpMiddleware: (
    request: ObservabilityRequest,
    response: ObservabilityResponse,
    next: ObservabilityNext,
  ) => void
  /** Prometheus exposition body + content type for a /metrics handler. */
  metrics(): Promise<{ body: string; contentType: string }>
}

const DURATION_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10]

/**
 * Per-service Prometheus registry with Node/process default metrics and
 * HTTP RED metrics. Each service creates its own instance so registries
 * never leak across workspaces in tests.
 */
export function createObservability(serviceName: string): ServiceObservability {
  const registry = new Registry()
  collectDefaultMetrics({ register: registry })

  const requestsTotal = new Counter({
    name: 'ehim_http_requests_total',
    help: 'Total HTTP requests handled by the service',
    labelNames: ['service', 'method', 'route', 'status'],
    registers: [registry],
  })

  const requestDuration = new Histogram({
    name: 'ehim_http_request_duration_seconds',
    help: 'HTTP request duration in seconds',
    labelNames: ['service', 'method', 'route'],
    buckets: DURATION_BUCKETS,
    registers: [registry],
  })

  function routeLabel(request: ObservabilityRequest): string {
    const routePath = request.route?.path
    if (routePath) {
      return `${request.baseUrl ?? ''}${routePath}` || '/'
    }
    return request.path ?? request.originalUrl ?? 'unmatched'
  }

  const httpMiddleware = (
    request: ObservabilityRequest,
    response: ObservabilityResponse,
    next: ObservabilityNext,
  ): void => {
    const started = process.hrtime.bigint()
    response.once('finish', () => {
      const seconds = Number(process.hrtime.bigint() - started) / 1e9
      const route = routeLabel(request)
      const status = String(response.statusCode)
      requestsTotal.inc({
        service: serviceName,
        method: request.method,
        route,
        status,
      })
      requestDuration.observe(
        { service: serviceName, method: request.method, route },
        seconds,
      )
    })
    next()
  }

  return {
    serviceName,
    registry,
    httpMiddleware,
    async metrics() {
      return { body: await registry.metrics(), contentType: registry.contentType }
    },
  }
}
