import { createServer } from 'node:http'
import { handleRequest } from './app.js'
import config from './config.js'

const server = createServer(handleRequest)

server.listen(config.port, '127.0.0.1', () => {
  process.stdout.write(`Commerce API listening on http://127.0.0.1:${config.port}\n`)
})

export { server }
