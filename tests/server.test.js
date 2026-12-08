import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'node:http'
import app from '../src/app.js'

test('unknown paths return 404', async () => {
  const server = createServer(app)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/missing`)
    assert.equal(response.status, 404)
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  }
})
