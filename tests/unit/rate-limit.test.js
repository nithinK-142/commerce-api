import assert from 'node:assert/strict'
import test from 'node:test'
import { createRateLimiter } from '../../src/lib/rate-limit.js'

test('rate limiter allows the configured count and reports the retry window', () => {
  let timestamp = 1000
  const middleware = createRateLimiter({ windowMs: 10000, maximum: 5, now: () => timestamp })

  function sendRequest() {
    let error
    middleware({ ip: '127.0.0.1' }, {}, (nextError) => { error = nextError })
    return error
  }

  for (let count = 0; count < 5; count += 1) assert.equal(sendRequest(), undefined)

  const limited = sendRequest()
  assert.equal(limited.status, 429)
  assert.equal(limited.code, 'RATE_LIMITED')
  assert.equal(limited.headers['Retry-After'], '10')

  timestamp += 10000
  assert.equal(sendRequest(), undefined)
})
