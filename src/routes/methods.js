const apiRoutes = [
  [/^\/health$/, ['GET', 'HEAD']],
  [/^\/api\/(overview|categories|brands|products|search)$/, ['GET', 'HEAD']],
  [/^\/api\/products\/[^/]+$/, ['GET', 'HEAD']],
  [/^\/api\/customers$/, ['GET', 'HEAD', 'POST']],
  [/^\/api\/customers\/[^/]+$/, ['GET', 'HEAD', 'PUT', 'DELETE']],
  [/^\/api\/customers\/[^/]+\/addresses$/, ['POST']],
  [/^\/api\/customers\/[^/]+\/orders$/, ['GET', 'HEAD']],
  [/^\/api\/carts$/, ['POST']],
  [/^\/api\/carts\/[^/]+$/, ['GET', 'HEAD', 'DELETE']],
  [/^\/api\/carts\/[^/]+\/items$/, ['POST']],
  [/^\/api\/carts\/[^/]+\/items\/[^/]+$/, ['PUT', 'PATCH', 'DELETE']],
  [/^\/api\/carts\/[^/]+\/checkout$/, ['POST']],
  [/^\/api\/orders$/, ['GET', 'HEAD', 'POST']],
  [/^\/api\/orders\/[^/]+$/, ['GET', 'HEAD']],
  [/^\/api\/orders\/[^/]+\/status$/, ['PATCH']],
  [/^\/api\/payments$/, ['GET', 'HEAD']],
  [/^\/api\/payments\/[^/]+$/, ['GET', 'HEAD']],
  [/^\/api\/payments\/[^/]+\/refund$/, ['POST']],
  [/^\/api\/shipments$/, ['GET', 'HEAD']],
  [/^\/api\/shipments\/[^/]+$/, ['GET', 'HEAD']],
  [/^\/api\/shipments\/[^/]+\/status$/, ['PATCH']],
  [/^\/api\/inventory$/, ['GET', 'HEAD']],
  [/^\/api\/inventory\/[^/]+\/movements$/, ['GET', 'HEAD']],
  [/^\/api\/inventory\/[^/]+\/adjust$/, ['POST']],
  [/^\/api\/reports\/(sales|funnel)$/, ['GET', 'HEAD']],
  [/^\/api\/webhooks$/, ['GET', 'HEAD', 'POST']],
  [/^\/api\/webhooks\/[^/]+\/replay$/, ['POST']],
  [/^\/api\/simulate\/(slow|redirect|cache|protected|throttle|failure)$/, ['GET', 'HEAD']],
]

export function allowedMethods(path) {
  return apiRoutes.find(([pattern]) => pattern.test(path))?.[1]
}
