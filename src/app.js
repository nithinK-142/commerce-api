export function handleRequest(request, response) {
  const pathname = new URL(request.url, 'http://localhost').pathname
  response.setHeader('content-type', 'application/json; charset=utf-8')

  if (request.method === 'GET' && pathname === '/health') {
    response.writeHead(200)
    response.end(JSON.stringify({ status: 'ok' }))
    return
  }

  response.writeHead(404)
  response.end(JSON.stringify({ error: 'Route not found.' }))
}
