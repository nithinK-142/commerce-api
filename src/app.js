import express from 'express'

const app = express()
app.disable('x-powered-by')
app.use(express.json({ limit: '512kb' }))

app.get('/health', (_req, res) => res.json({ status: 'ok' }))
app.use((_req, res) => res.status(404).json({ error: 'Route not found.', code: 'ROUTE_NOT_FOUND' }))

export default app
