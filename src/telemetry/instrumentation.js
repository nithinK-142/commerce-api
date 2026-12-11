import config from '../config.js'
import { NodeSDK } from '@opentelemetry/sdk-node'
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http'
import { ExpressInstrumentation } from '@opentelemetry/instrumentation-express'
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg'
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http'
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http'
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics'
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http'
import { BatchLogRecordProcessor } from '@opentelemetry/sdk-logs'

const headers = config.otlpToken ? { Authorization: `Bearer ${config.otlpToken}` } : {}
const sdk = new NodeSDK({
  serviceName: config.serviceName,
  traceExporter: new OTLPTraceExporter({ url: `${config.otlpEndpoint}/v1/traces`, headers }),
  logRecordProcessors: [new BatchLogRecordProcessor({
    exporter: new OTLPLogExporter({ url: `${config.otlpEndpoint}/v1/logs`, headers }),
  })],
  metricReaders: [new PeriodicExportingMetricReader({
    exporter: new OTLPMetricExporter({ url: `${config.otlpEndpoint}/v1/metrics`, headers }),
    exportIntervalMillis: 5000,
  })],
  instrumentations: [new HttpInstrumentation(), new ExpressInstrumentation(), new PgInstrumentation()],
})

sdk.start()

export async function shutdownTelemetry() {
  await sdk.forceFlush()
  await sdk.shutdown()
}
