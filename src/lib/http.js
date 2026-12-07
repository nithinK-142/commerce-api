export function httpError(status, message, code = 'REQUEST_FAILED') {
  const error = new Error(message)
  error.status = status
  error.code = code
  return error
}

export function integer(value, fallback, min = 1, max = 100) {
  if (typeof value === 'string' && !/^\d+$/.test(value)) return fallback
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < min) return fallback
  return Math.min(parsed, max)
}

export function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next)
}

export function normalizeError(error) {
  if (error.type === 'entity.parse.failed') {
    error.status = 400
    error.code = 'INVALID_JSON'
  } else if (error.type === 'entity.too.large') {
    error.status = 413
    error.code = 'PAYLOAD_TOO_LARGE'
  } else if (error.code === '23505') {
    error.status = 409
    error.code = 'DUPLICATE_RESOURCE'
  } else if (error.code === '23503') {
    error.status = 409
    error.code = 'RESOURCE_IN_USE'
  } else if (error.code === '23514') {
    error.status = 422
    error.code = 'CONSTRAINT_VIOLATION'
  } else if (error.code === '22P02') {
    error.status = 400
    error.code = 'INVALID_VALUE'
  }
  return error
}

export function methodNotAllowed(methods) {
  const allowed = [...methods, 'OPTIONS'].join(', ')
  return (_req, res) => {
    res.set('Allow', allowed).status(405).json({
      error: 'Method not allowed.',
      code: 'METHOD_NOT_ALLOWED',
      allowed: allowed.split(', '),
    })
  }
}

