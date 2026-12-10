export function createRateLimiter({ windowMs, maximum, now = Date.now }) {
  const buckets = new Map()

  return function rateLimit(req, _res, next) {
    const timestamp = now()
    const key = req.ip || req.socket?.remoteAddress || 'unknown'
    let bucket = buckets.get(key)

    if (!bucket || bucket.resetAt <= timestamp) {
      bucket = { count: 0, resetAt: timestamp + windowMs }
      buckets.set(key, bucket)
    }

    if (bucket.count >= maximum) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - timestamp) / 1000))
      const error = new Error('Simulation rate limit exceeded.')
      error.status = 429
      error.code = 'RATE_LIMITED'
      error.headers = { 'Retry-After': String(retryAfter) }
      return next(error)
    }

    bucket.count += 1
    return next()
  }
}
