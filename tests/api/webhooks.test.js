import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { request, json } from './helpers.js'

test('webhook ingestion validates payloads, prevents duplicates and supports replay', async () => {
  const invalid = await request('/api/webhooks', {
    method: 'POST',
    body: json({ event_type: 'test.invalid', payload: [] }),
  })
  assert.equal(invalid.response.status, 400)

  const eventKey = `api-test:${randomUUID()}`
  const input = {
    event_key: eventKey,
    event_type: 'test.received',
    payload: { source: 'node-test' },
  }

  const created = await request('/api/webhooks', { method: 'POST', body: json(input) })
  assert.equal(created.response.status, 202)
  assert.equal(created.body.status, 'pending')

  const duplicate = await request('/api/webhooks', { method: 'POST', body: json(input) })
  assert.equal(duplicate.response.status, 409)

  const list = await request('/api/webhooks?status=pending&limit=10')
  assert.equal(list.response.status, 200)
  assert.ok(list.body.data.some((item) => String(item.id) === String(created.body.id)))

  const replay = await request(`/api/webhooks/${created.body.id}/replay`, { method: 'POST' })
  assert.equal(replay.response.status, 202)
  assert.equal(replay.body.attempts, 1)
})
