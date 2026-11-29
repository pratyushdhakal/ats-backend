import { app } from "./app.js";
// Cloudflare Workers entry (see wrangler.jsonc `main`).
//
// The Hono app IS the Worker: its `fetch` is the Worker handler, so there is
// no serve() here and nothing from src/index.ts — loading that file would
// start a Node HTTP server and run boot-time migrations. Neither applies on
// Workers: migrations run BEFORE `wrangler deploy` instead (README, and
// src/db/migrate.ts is only ever invoked from the Node side).
export default app;
