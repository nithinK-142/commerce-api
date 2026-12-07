import express from 'express'
import { registerRoutes } from './routes/index.js'

const app = express()
app.disable('x-powered-by')
app.use(express.json({ limit: '512kb' }))
registerRoutes(app)
app.use((_req, res) => res.status(404).json({ error: 'Route not found.', code: 'ROUTE_NOT_FOUND' }))

export default app
