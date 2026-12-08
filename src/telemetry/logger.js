function write(level, message, attributes = {}) {
  const output = { timestamp: new Date().toISOString(), level, message, ...attributes }
  const sink = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log
  sink(JSON.stringify(output))
}

const logger = Object.fromEntries(
  ['debug', 'info', 'warn', 'error'].map((level) => [level, (message, attributes) => write(level, message, attributes)]),
)

export default logger
