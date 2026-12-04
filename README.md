```
npm install
npm run dev
```

```
open http://localhost:8000
```

Shares the same Postgres DB as the HireFlow Next.js app (port 3000).
Auth is shared via Better Auth on the same tables, so `DATABASE_URL`
and `BETTER_AUTH_SECRET` must match HireFlow's `.env`.
`CORS_ORIGIN` must be the frontend URL (`http://localhost:3000`).

## Deploy — Cloudflare Workers

The repo runs in two shapes:

- **Node** (`npm run dev`, `npm start`): `src/index.ts` boots the HTTP server
  and applies pending migrations before serving (see AGENTS.md).
- **Workers** (`npm run deploy`): `src/worker.ts` exports the Hono app as the
  Worker. There is no boot on Workers, so migrations are applied from the Node
  side *before* deploying — see below.

First deploy:

```sh
npx wrangler login                 # browser OAuth, no card needed
npx wrangler secret put DATABASE_URL         # PROD Neon connection string
npx wrangler secret put BETTER_AUTH_SECRET    # must match HireFlow prod
npx wrangler secret put RESEND_API_KEY
npm run deploy                     # -> https://ats-backend.<subdomain>.workers.dev
```

Non-secret vars live in `wrangler.jsonc` (`vars`): `CORS_ORIGIN`, `FRONTEND_URL`,
`BETTER_AUTH_URL`, `MAGIC_LINK_FROM`. `NODE_ENV=production` is already set there —
secure cookies (`src/modules/public/public.route.ts`) depend on it.

### Migrations for a Workers deploy

`npm run drizzle:migrate` applies every migration the target database has not
seen, and records them **per database** (so point `DATABASE_URL` at PROD when
migrating prod). Run it before each deploy that includes new migrations:

```sh
DATABASE_URL=<prod-url> npm run drizzle:migrate
npm run deploy
```

To automate it: on Cloudflare, Workers & Pages → your worker → Settings →
Build & Deploy → connect the GitHub repo, and set the build command to
`npm run drizzle:migrate && npm run build` (with `DATABASE_URL` as a build
secret). Every push then migrates first and deploys second.

### One-command deploy

```sh
cp .env.live.example .env.live   # once: paste the Worker's DATABASE_URL
npm run deploy:live              # migrate live -> typecheck -> deploy -> /health
```

`deploy:live` (scripts/deploy-live.mjs) is the only path that applies
migrations to the live database; plain `npm run deploy` runs `tsc --noEmit`
first (via `predeploy`) but never touches the schema. The script refuses to run
if `LIVE_DATABASE_URL` is missing, points at localhost, or matches the staging
host in `.env` / `.dev.vars`. Use `-- --dry-run` to see the plan and
`-- --yes` for CI.

### Local Workers dev

```sh
# one-time: put the same values as .env into .dev.vars (gitignored)
npm run cf:dev                     # wrangler dev on :8787
```

Note: `wrangler dev` needs `.dev.vars`, not `.env`. Node dev (`npm run dev`)
keeps using `.env`.
