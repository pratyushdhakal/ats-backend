import { AsyncLocalStorage } from "node:async_hooks"
import ws from "ws"
import { neonConfig, Pool } from "@neondatabase/serverless"
import { drizzle, type NeonDatabase } from "drizzle-orm/neon-serverless"
import * as schema from "./schema.js"

// No `import "dotenv/config"` here: this module is part of BOTH runtime
// graphs. The Node entry (src/index.ts) loads dotenv on line 1, before
// anything reaches this file, and Cloudflare Workers has no .env file to
// read (its vars/secrets arrive via process.env from wrangler instead).

// Node 22+ ships a native WebSocket, but Neon's Pool driver is battle-tested
// against the `ws` package. The native (undici) socket surfaces connection
// failures as a bare `ErrorEvent` with no message and ~10s timeouts — exactly
// the `DrizzleQueryError ... cause: ErrorEvent` seen on every query
// (get-session, POST /api/organizations, even /health `select 1`).
// Pin the driver to `ws` so failures become real Postgres/network errors.
//
// On Cloudflare Workers this pin must NOT be applied: `ws` speaks raw TCP
// (a Node-ism), while Workers already provides a proper WebSocket client and
// is where `ws` would be wrong. Workers identify themselves via the
// navigator.userAgent set by the runtime.
const isCloudflareWorkers =
  globalThis.navigator?.userAgent === "Cloudflare-Workers"

if (!isCloudflareWorkers) {
  neonConfig.webSocketConstructor = ws as unknown as typeof WebSocket
}

type DbInstance = { pool: Pool; db: NeonDatabase<typeof schema> & { $client: Pool } }

// Neon surfaces idle-connection failures (server closing an idle WebSocket,
// network blip, process teardown) as a Pool "error" event. Without a listener,
// Node's EventEmitter throws "Unhandled error" and kills the process — even
// though no query failed. Swallow-and-log here; the pool drops that client.
function createInstance(connectionString: string): DbInstance {
  const pool = new Pool({ connectionString })
  pool.on("error", (err: Error) => {
    console.error("[db] idle pool client error", err)
  })
  return { pool, db: drizzle(pool, { schema }) }
}

// ── Why `db` is a Proxy ────────────────────────────────────────────────────
//
// Cloudflare Workers forbid reusing I/O across requests: a WebSocket opened
// while handling request A is rejected if request B touches it
// ("Cannot perform I/O on behalf of a different request"). A module-scope
// Pool therefore fails ~25% of requests — intermittently, which is the worst
// kind of broken (login works, then 500s, then works again).
//
// Neon's docs for edge runtimes say it plainly: Pool/Client "must be
// connected, used and closed within a single request handler". So on Workers
// each request gets its OWN instance — created by the middleware in app.ts,
// stored in AsyncLocalStorage, closed when the response is done. Node is
// unaffected: it gets one shared instance for the process (normal pooling).
//
// Services import `db` at module scope, so this Proxy resolves to the
// current request's instance at call time.
// On Workers there is still a module-scope instance, but ONLY as a fallback
// for boot-time reads: better-auth's drizzleAdapter inspects the drizzle
// instance while building its config (dialect/entityKind — no query, no I/O).
// Every request-time query goes through the AsyncLocalStorage instance the
// app.ts middleware creates — never this one.
const shared: DbInstance = createInstance(process.env.DATABASE_URL!)

const requestStore = new AsyncLocalStorage<DbInstance>()

function currentInstance(): DbInstance {
  return requestStore.getStore() ?? shared
}

export const db = new Proxy({} as NeonDatabase<typeof schema> & { $client: Pool }, {
  get(_target, prop) {
    const value = Reflect.get(currentInstance().db, prop)
    return typeof value === "function" ? value.bind(currentInstance().db) : value
  },
  has(_target, prop) {
    return Reflect.has(currentInstance().db, prop)
  },
  getPrototypeOf() {
    return Reflect.getPrototypeOf(currentInstance().db)
  },
})

// Per-request scope for Workers (see above). app.ts wraps every request in
// `run()` so the Proxy above can find the right instance.
export const requestDb = {
  enabled: isCloudflareWorkers,
  create: createInstance,
  run: <T>(instance: DbInstance, fn: () => Promise<T>): Promise<T> =>
    requestStore.run(instance, fn),
  close: async (instance: DbInstance): Promise<void> => {
    try {
      await instance.pool.end()
    } catch (err) {
      console.error("[db] error closing per-request pool", err)
    }
  },
}

// Node only: drain the shared pool on shutdown (src/index.ts). On Workers
// there is no shared pool — each request closes its own.
export async function closeDb(): Promise<void> {
  await shared?.pool.end()
}
