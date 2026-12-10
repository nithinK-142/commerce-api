import { trace, SpanStatusCode } from '@opentelemetry/api'

const tracer = trace.getTracer('commerce-api')

export function withSpan(name, attributes, callback) {
  return tracer.startActiveSpan(name, { attributes }, async (span) => {
    try {
      return await callback(span)
    } catch (error) {
      span.recordException(error)
      span.setStatus({ code: SpanStatusCode.ERROR, message: error.message })
      throw error
    } finally {
      span.end()
    }
  })
}
