import { integer } from './http.js'

export function pageOptions(req, maximum = 100) {
  return {
    page: integer(req.query.page, 1, 1, 100000),
    limit: integer(req.query.limit, 25, 1, maximum),
  }
}

export function sendPage(res, rows, total, page, limit) {
  res.json({
    data: rows,
    pagination: {
      page,
      limit,
      total: Number(total),
      pages: Math.ceil(Number(total) / limit),
      has_next: page * limit < Number(total),
      has_previous: page > 1,
    },
  })
}

