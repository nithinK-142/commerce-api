import { trace } from '@opentelemetry/api'

export function traceID() {
  return trace.getActiveSpan()?.spanContext().traceId || null
}
