import assert from 'node:assert/strict'
import test from 'node:test'
import { httpError, integer, methodNotAllowed, normalizeError } from '../../src/lib/http.js'

test('integer parsing applies fallback and bounds', () => {
  assert.equal(integer('12', 1, 1, 10), 10)
  assert.equal(integer('0', 1, 1, 10), 1)
  assert.equal(integer('nope', 7, 1, 10), 7)
  assert.equal(integer(5, 1, 1, 10), 5)
})

test('HTTP errors carry status and stable error codes', () => {
  const error = httpError(409, 'Conflict', 'RESOURCE_CONFLICT')
  assert.equal(error.status, 409)
  assert.equal(error.code, 'RESOURCE_CONFLICT')
  assert.equal(error.message, 'Conflict')
})

test('error normalization maps parser and PostgreSQL failures to HTTP responses', () => {
  const cases = [
    [{ type: 'entity.parse.failed' }, 400, 'INVALID_JSON'],
    [{ type: 'entity.too.large' }, 413, 'PAYLOAD_TOO_LARGE'],
    [{ code: '23505' }, 409, 'DUPLICATE_RESOURCE'],
    [{ code: '23503' }, 409, 'RESOURCE_IN_USE'],
    [{ code: '23514' }, 422, 'CONSTRAINT_VIOLATION'],
    [{ code: '22P02' }, 400, 'INVALID_VALUE'],
  ]

  for (const [error, status, code] of cases) {
    const normalized = normalizeError(error)
    assert.equal(normalized.status, status)
    assert.equal(normalized.code, code)
  }
})

test('method guard returns the allowed methods and OPTIONS header', () => {
  let status
  let body
  let allow
  const response = {
    set(name, value) {
      assert.equal(name, 'Allow')
      allow = value
      return this
    },
    status(value) {
      status = value
      return this
    },
    json(value) {
      body = value
      return this
    },
  }

  methodNotAllowed(['GET', 'HEAD'])({}, response)
  assert.equal(status, 405)
  assert.equal(allow, 'GET, HEAD, OPTIONS')
  assert.deepEqual(body.allowed, ['GET', 'HEAD', 'OPTIONS'])
})
