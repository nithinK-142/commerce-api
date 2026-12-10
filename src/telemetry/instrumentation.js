import config from '../config.js'
import { NodeSDK } from '@opentelemetry/sdk-node'
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http'
import { ExpressInstrumentation } from '@opentelemetry/instrumentation-express'
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg'
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http'

const headers = config.otlpToken ? { Authorization: `Bearer ${config.otlpToken}` } : {}
const sdk = new NodeSDK({
  serviceName: config.serviceName,
  traceExporter: new OTLPTraceExporter({ url: `${config.otlpEndpoint}/v1/traces`, headers }),
  instrumentations: [new HttpInstrumentation(), new ExpressInstrumentation(), new PgInstrumentation()],
})

sdk.start()

export async function shutdownTelemetry() {
  await sdk.forceFlush()
  await sdk.shutdown()
}
