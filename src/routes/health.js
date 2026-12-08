import { Router } from 'express'
import * as db from '../db.js'
import { asyncRoute } from '../lib/http.js'

const router = Router()

router.get('/health', asyncRoute(async (_req, res) => {
  await db.query('SELECT 1')
  res.json({ status: 'ok', database: 'connected' })
}))

export default router
