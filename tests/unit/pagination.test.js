import assert from 'node:assert/strict'
import test from 'node:test'
import { pageOptions, sendPage } from '../../src/lib/pagination.js'

test('pagination parses and bounds page parameters', () => {
  assert.deepEqual(pageOptions({ query: { page: '3', limit: '20' } }), {
    page: 3,
    limit: 20,
  })
  assert.deepEqual(pageOptions({ query: { page: '0', limit: '500' } }, 50), {
    page: 1,
    limit: 50,
  })
})

test('paginated response includes consistent navigation metadata', () => {
  let response
  sendPage({ json: (value) => { response = value } }, [{ id: 1 }], 21, 2, 10)

  assert.deepEqual(response, {
    data: [{ id: 1 }],
    pagination: {
      page: 2,
      limit: 10,
      total: 21,
      pages: 3,
      has_next: true,
      has_previous: true,
    },
  })
})
