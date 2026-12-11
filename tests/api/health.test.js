import assert from 'node:assert/strict'
import test from 'node:test'
import { request } from './helpers.js'

test('health endpoint verifies PostgreSQL connectivity', async () => {
  const { response, body } = await request('/health')
  assert.equal(response.status, 200)
  assert.equal(body.status, 'ok')
  assert.equal(body.database, 'connected')
})
