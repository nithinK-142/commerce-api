import { createServer } from 'node:http'
import { handleRequest } from './app.js'

const port = Number(process.env.PORT || 3001)
const server = createServer(handleRequest)

server.listen(port, '127.0.0.1', () => {
  process.stdout.write(`Commerce API listening on http://127.0.0.1:${port}\n`)
})

export { server }
