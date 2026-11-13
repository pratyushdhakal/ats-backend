import "dotenv/config";
import { serve } from "@hono/node-server";
import { app } from "./app.js";
import { pool } from "./db/index.js";
import { runMigrations } from "./db/migrate.js";
import { startEmailOutboxWorker, stopEmailOutboxWorker, } from "./lib/email-outbox.js";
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
    // The outbox worker is a polling publisher: the HTTP request only writes
    // the email intent, and this loop delivers it with retries.
    startEmailOutboxWorker();
    // Let in-flight requests finish, then drain the Neon pool so its WebSockets
    // close cleanly instead of erroring during process teardown (esp. tsx watch).
    let shuttingDown = false;
    for (const signal of ["SIGINT", "SIGTERM"]) {
        process.on(signal, () => {
            if (shuttingDown)
                return;
            shuttingDown = true;
            void stopEmailOutboxWorker()
                .catch((err) => console.error("[email-outbox] stop failed", err))
                .finally(() => {
                server.close(() => {
                    pool
                        .end()
                        .catch((err) => console.error("[db] error draining pool", err))
                        .finally(() => process.exit(0));
                });
            });
            // Long enough for the in-flight send (20s timeout) to finish.
            setTimeout(() => process.exit(0), 30_000).unref();
        });
    }
}
void start().catch((err) => {
    console.error("[server] failed to start", err);
    process.exit(1);
});
