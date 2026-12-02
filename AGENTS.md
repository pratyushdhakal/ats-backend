# AGENTS.md

## Stack

Hono API on `@hono/node-server` (Node) with a Cloudflare Workers entry (`src/worker.ts` + `wrangler.jsonc`), Drizzle ORM, Neon PostgreSQL (serverless, WebSocket pool), Better Auth (magic link), Resend for email, Zod v4.

## Commands

| Task | Command |
|------|---------|
| Dev server | `npm run dev` |
| Build | `npm run build` (tsc + copy the .sql migrations into `dist/`) |
| Start | `npm start` |
| Typecheck | `npx tsc --noEmit` |
| Workers dev | `npm run cf:dev` (wrangler dev, reads `.dev.vars` — not `.env`) |
| Workers deploy | `npm run deploy` (secrets via `npx wrangler secret put <NAME>`) |
| DB generate migration | `npm run drizzle:generate` |
| DB migrate | `npm run drizzle:migrate` |
| DB push schema | `npm run drizzle:push` |

## Migrations

**This service owns the canonical schema and the migrations.** `src/db/schema.ts` and `src/db/migrations/` are the source of truth — the HireFlow frontend keeps a stale local mirror and must never push against the database.

`src/index.ts` applies any pending migration **on boot** (`src/db/migrate.ts`), so a deploy can never ship code that expects a schema the database does not have. The process refuses to serve traffic if it cannot bring the schema up to date.

Why it lives here rather than in CI: this repo has no CI, no Dockerfile and no deploy pipeline that runs `drizzle-kit migrate`. Boot-time migration is the only thing that can guarantee code and schema agree.

**Exception — Cloudflare Workers.** The Workers entry (`src/worker.ts`) never runs `start()`: a Worker has no filesystem to read the `.sql` folder from and boots many isolates at once, so boot-time migration is impossible there. A Workers deploy must run `npm run drizzle:migrate` from the Node side *before* `npm run deploy` (manually, or as the Workers Builds build command — see README). The Node deploy path above is unchanged.

**Second exception — connection scope.** On Workers, Cloudflare rejects any I/O created in one request and touched by another, so a module-scope `Pool` fails ~25% of requests with a bare 500 (`Cannot perform I/O on behalf of a different request`). `src/db/index.ts` therefore hands out a per-request instance via `AsyncLocalStorage` (middleware in `src/app.ts` creates and closes it); the module-scope instance there exists only for boot-time reads (better-auth inspects the drizzle instance at init). Node keeps the normal shared pool. Never "optimize" this back into a shared Worker pool.

Two details that matter:

- `tsc` does not copy `.sql` files, so `npm run build` runs `scripts/copy-migrations.mjs` to put them in `dist/db/migrations/` — the boot-time migrator resolves the folder next to itself, so dev (`src/db/migrations`) and prod (`dist/db/migrations`) both work.
- Drizzle's postgres migrator writes to the `drizzle` schema (`drizzle.__drizzle_migrations`), the same table `drizzle-kit migrate` uses. The two paths never disagree about what has been applied.

## Conventions

- **Routes**: `src/modules/*/**.route.ts` — one Hono router per module, mounted in `src/app.ts`. The route file owns HTTP concerns (status codes, cookies, bodies); `*.service.ts` owns the data.
- **Services**: return a discriminated union of states (`{ state: "ok" | "declined" | "expired" | ... }`), never throw for business outcomes. The route maps a state to a status code. This is what lets the same outcome (e.g. "this application expired") carry its context (the job it belonged to) all the way to the client.
- **Schema**: Drizzle tables in `src/db/schema.ts`, snake_case column names, camelCase properties.
- **Auth**: Better Auth with magic link. The candidate-facing flow (`src/modules/public`) uses its own session model: `candidate_session` (90-day cookie) + `application_token` (emailed links).
- **Magic links are emailed as a frontend URL, never as this API's verify endpoint.** `sendMagicLink` rewrites better-auth's URL to `${FRONTEND_URL}/auth/verify?token=…`, and that page performs the verify call from JavaScript. Reason: `GET /api/auth/magic-link/verify` consumes the single-use token, and mail scanners (Outlook Safe Links, corporate filters) fetch every link before the recipient does. The frontend page must exist at exactly that path — if it is renamed or removed, every sign-in email 404s.
- **The browser must call this API same-origin.** The HireFlow frontend rewrites `/api/*` to this service (`next.config.mjs`), so the session cookie is first-party and `SameSite=Lax`. Do not "simplify" that back to a direct cross-origin URL with `credentials: include`: a cookie set on the `*.workers.dev` host is never visible to the frontend's server components (they forward the browser's `Cookie` header manually), so every verify succeeds and the user still lands on `/login`. `CORS_ORIGIN` / `FRONTEND_URL` must name the frontend origin, not this API.
- **Copy**: one verb per action. The candidate-facing flow says "cancel" for withdrawing an application — the trigger, the dialog, the panels and both email templates all use it. The DB enum stays `declined`; internal state names are not user-facing.
