import app from './app.js'
import config from './config.js'

const server = app.listen(config.port, '127.0.0.1', () => {
  process.stdout.write(`Commerce API listening on http://127.0.0.1:${config.port}\n`)
})

export { app, server }
