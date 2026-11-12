import "dotenv/config";
import { serve } from "@hono/node-server";
import { app } from "./app.js";
import { pool } from "./db/index.js";
import { runMigrations } from "./db/migrate.js";
export { app };
const port = Number(process.env.PORT ?? 8000);
async function start() {
    // Bring the schema up to date BEFORE serving. This service owns the
    // canonical schema and the migrations, and nothing else applies them —
    // without this a deploy could ship code ahead of its schema.
    try {
        await runMigrations();
        console.log("[db] migrations up to date");
    }
    catch (err) {
        console.error("[db] migrations failed — refusing to serve against a stale schema", err);
        process.exit(1);
    }
    const server = serve({
        fetch: app.fetch,
        port,
    }, (info) => {
        console.log(`Server is running on http://localhost:${info.port}`);
    });
    // Let in-flight requests finish, then drain the Neon pool so its WebSockets
    // close cleanly instead of erroring during process teardown (esp. tsx watch).
    let shuttingDown = false;
    for (const signal of ["SIGINT", "SIGTERM"]) {
        process.on(signal, () => {
            if (shuttingDown)
                return;
            shuttingDown = true;
            server.close(() => {
                pool
                    .end()
                    .catch((err) => console.error("[db] error draining pool", err))
                    .finally(() => process.exit(0));
            });
            setTimeout(() => process.exit(0), 10_000).unref();
        });
    }
}
void start();
