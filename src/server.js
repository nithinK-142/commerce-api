import app from './app.js'
import config from './config.js'
import * as db from './db.js'
import logger from './telemetry/logger.js'
import { shutdownTelemetry } from './telemetry/instrumentation.js'

const server = app.listen(config.port, '127.0.0.1', () => {
  logger.info('Commerce API listening', {
    address: `http://127.0.0.1:${config.port}`,
    database_schema: config.databaseSchema,
  })
})

let shutdownPromise

export function shutdown(signal) {
  if (shutdownPromise) return shutdownPromise

  logger.info('Commerce API shutting down', { signal })
  shutdownPromise = new Promise((resolve) => {
    server.close(async (error) => {
      try {
        await db.close()
        await shutdownTelemetry()
        if (error) throw error
        resolve()
      } catch (shutdownError) {
        logger.error('Shutdown failed', { error: shutdownError.message })
        process.exitCode = 1
        resolve()
      }
    })
  })

  return shutdownPromise
}

process.once('SIGINT', () => shutdown('SIGINT'))
process.once('SIGTERM', () => shutdown('SIGTERM'))

export { app, server }
