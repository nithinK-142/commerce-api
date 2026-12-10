# Commerce API

Synthetic PostgreSQL API for Sentinel observability testing.

## Run

Requires Node.js 22.15+, pnpm and PostgreSQL.

```sh
cp .env.example .env
# Set DATABASE_URL to a dedicated test database.
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm dev
```

API: `http://127.0.0.1:3001`

`DB_SCHEMA` must start with `commerce_test`. Never use a production database.
