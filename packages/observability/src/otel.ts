import type { NodeSDK } from '@opentelemetry/sdk-node'

let sdk: NodeSDK | null = null
let started = false

/**
 * Starts OpenTelemetry auto-instrumentation when OTEL_EXPORTER_OTLP_ENDPOINT
 * is configured. No-op otherwise, so services run without a collector.
 * Traces are exported over OTLP/HTTP to `<endpoint>/v1/traces`.
 */
export async function initTelemetry(serviceName: string, endpoint?: string): Promise<void> {
  if (!endpoint || started) {
    return
  }

  const [{ NodeSDK: Sdk }, { getNodeAutoInstrumentations }, { OTLPTraceExporter }, { resourceFromAttributes }] =
    await Promise.all([
      import('@opentelemetry/sdk-node'),
      import('@opentelemetry/auto-instrumentations-node'),
      import('@opentelemetry/exporter-trace-otlp-http'),
      import('@opentelemetry/resources'),
    ])

  sdk = new Sdk({
    resource: resourceFromAttributes({ 'service.name': serviceName }),
    traceExporter: new OTLPTraceExporter({ url: `${endpoint.replace(/\/$/, '')}/v1/traces` }),
    instrumentations: [getNodeAutoInstrumentations()],
  })
  sdk.start()
  started = true
}

export async function shutdownTelemetry(): Promise<void> {
  if (!sdk) {
    return
  }
  await sdk.shutdown()
  sdk = null
  started = false
}
