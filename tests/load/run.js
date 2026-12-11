import { performance } from 'node:perf_hooks'
import { profiles, routes } from './profiles.js'

const profileName = process.argv[2] || 'normal'
const profile = profiles[profileName]
if (!profile) throw new Error(`Unknown load profile: ${profileName}`)

const baseURL = new URL(process.env.API_BASE_URL || 'http://127.0.0.1:3001')
const startedAt = performance.now()
const deadline = startedAt + profile.durationMs
const latencies = []
const statusCounts = Object.create(null)
let nextRoute = 0
let requests = 0
let httpFailures = 0
let networkErrors = 0
let timeouts = 0
let stopWorkers = false

async function worker() {
  let consecutiveErrors = 0
  while (!stopWorkers && performance.now() < deadline) {
    const remaining = deadline - performance.now()
    const timeout = Math.max(1, Math.floor(Math.min(profile.requestTimeoutMs, remaining)))
    const path = routes[nextRoute++ % routes.length]
    const requestStartedAt = performance.now()

    try {
      const response = await fetch(new URL(path, baseURL), {
        headers: { accept: 'application/json' },
        redirect: 'manual',
        signal: AbortSignal.timeout(timeout),
      })
      await response.arrayBuffer()
      const elapsed = performance.now() - requestStartedAt
      latencies.push(elapsed)
      requests += 1
      consecutiveErrors = 0
      statusCounts[response.status] = (statusCounts[response.status] || 0) + 1
      if (!response.ok) httpFailures += 1
    } catch (error) {
      if (performance.now() >= deadline) break
      networkErrors += 1
      consecutiveErrors += 1
      if (error.name === 'TimeoutError') timeouts += 1
      if (consecutiveErrors >= profile.maxConsecutiveErrors) {
        stopWorkers = true
        break
      }
      await new Promise((resolve) => setTimeout(resolve, profile.retryDelayMs))
    }
  }
}

function percentile(values, fraction) {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return Number(sorted[Math.ceil(sorted.length * fraction) - 1].toFixed(2))
}

await Promise.all(Array.from({ length: profile.concurrency }, () => worker()))
const durationMs = performance.now() - startedAt
const summary = {
  profile: profileName,
  durationMs: Math.round(durationMs),
  concurrency: profile.concurrency,
  requests,
  requestsPerSecond: Number((requests / (durationMs / 1000)).toFixed(2)),
  httpFailures,
  networkErrors,
  timeouts,
  latencyMs: {
    p50: percentile(latencies, 0.50),
    p95: percentile(latencies, 0.95),
    p99: percentile(latencies, 0.99),
  },
  statusCounts,
}

process.stdout.write(`${JSON.stringify(summary, null, 2)}
`)
if (httpFailures > 0 || networkErrors > 0) process.exitCode = 1
