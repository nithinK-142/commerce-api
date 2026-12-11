import assert from 'node:assert/strict'
import test from 'node:test'
import { request } from './helpers.js'

test('protected simulation endpoint distinguishes authentication and authorization', async () => {
  const missing = await request('/api/simulate/protected')
  assert.equal(missing.response.status, 401)
  assert.equal(missing.response.headers.get('www-authenticate'), 'Bearer')

  const invalid = await request('/api/simulate/protected', {
    headers: { authorization: 'Bearer invalid-token' },
  })
  assert.equal(invalid.response.status, 403)

  const token = process.env.SIMULATION_TOKEN || 'local-simulation-token'
  const allowed = await request('/api/simulate/protected', {
    headers: { authorization: `Bearer ${token}` },
  })
  assert.equal(allowed.response.status, 200)
  assert.equal(allowed.body.authorized, true)
})

test('simulation endpoints cover client, server and upstream failure responses', async () => {
  const cases = [
    ['bad-request', 400],
    ['not-found', 404],
    ['conflict', 409],
    ['validation', 422],
    ['internal', 500],
    ['bad-gateway', 502],
    ['provider', 503],
    ['timeout', 504],
  ]

  for (const [mode, status] of cases) {
    const result = await request(`/api/simulate/failure?mode=${mode}`)
    assert.equal(result.response.status, status, `mode=${mode}`)
    assert.ok(result.body.code)
    if (status === 500) assert.equal(result.body.error, 'Internal server error.')
  }

  const invalidMode = await request('/api/simulate/failure?mode=unknown')
  assert.equal(invalidMode.response.status, 400)

  const slow = await request('/api/simulate/slow?stage=upstream&ms=25')
  assert.equal(slow.response.status, 200)
  assert.equal(slow.body.completed, true)

  const invalidStage = await request('/api/simulate/slow?stage=unknown')
  assert.equal(invalidStage.response.status, 400)
})

test('simulation request limiter returns retry information after its limit', async () => {
  const results = await Promise.all(
    Array.from({ length: 6 }, () => request('/api/simulate/throttle')),
  )

  const limited = results.filter(({ response }) => response.status === 429)
  const accepted = results.filter(({ response }) => response.status === 200)
  assert.equal(accepted.length, 5)
  assert.equal(limited.length, 1)
  assert.ok(Number(limited[0].response.headers.get('retry-after')) >= 1)
  assert.equal(limited[0].body.code, 'RATE_LIMITED')
})
