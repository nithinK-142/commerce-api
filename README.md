# Commerce API

Synthetic PostgreSQL API for Sentinel observability testing.

## Run

Requires Node.js 22.15+, pnpm 12.29+ and PostgreSQL.

```sh
cp .env.example .env
# Set DATABASE_URL to a dedicated test database.
pnpm install --frozen-lockfile
pnpm db:migrate
pnpm db:seed
pnpm dev
```

API: `http://127.0.0.1:3001`

## Test

With the API running and seeded:

```sh
pnpm test:unit
pnpm test:api
pnpm load
pnpm load:stress
```

`pnpm test` runs unit and API suites. Load profiles are read-only.

`DB_SCHEMA` must start with `commerce_test`. Never use a production database.
