import { logs, SeverityNumber } from '@opentelemetry/api-logs'
import config from '../config.js'

const otelLogger = logs.getLogger('commerce-api')
const severities = {
  debug: SeverityNumber.DEBUG,
  info: SeverityNumber.INFO,
  warn: SeverityNumber.WARN,
  error: SeverityNumber.ERROR,
}

function write(level, message, attributes = {}) {
  const timestamp = Date.now()
  const record = {
    timestamp,
    observedTimestamp: timestamp,
    severityNumber: severities[level],
    severityText: level.toUpperCase(),
    body: message,
    attributes: {
      service: config.serviceName,
      environment: config.environment,
      ...attributes,
    },
  }

  otelLogger.emit(record)
  const output = {
    timestamp: new Date(timestamp).toISOString(),
    level,
    message,
    service: config.serviceName,
    environment: config.environment,
    ...attributes,
  }
  const sink = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log
  sink(JSON.stringify(output))
}

const logger = Object.fromEntries(
  Object.keys(severities).map((level) => [level, (message, attributes) => write(level, message, attributes)]),
)

export default logger
