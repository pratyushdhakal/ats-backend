import { migrate } from "drizzle-orm/neon-serverless/migrator";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { db } from "./index.js";
// The migrations folder sits NEXT TO THIS FILE: src/db/migrations in
// development (tsx runs the sources), dist/db/migrations in production
// (the build copies the .sql files there — tsc only emits JavaScript).
const migrationsFolder = resolve(dirname(fileURLToPath(import.meta.url)), "migrations");
// Apply every migration the database has not seen yet.
//
// Why this runs at boot: ats-backend owns the canonical schema and the
// migrations, and NOTHING else applies them — the repo has no CI, no
// Dockerfile and no deploy script that runs `drizzle:migrate`. Without
// this, a deploy could ship code that expects a schema the database
// does not have, and the mismatch would only show up as a runtime
// error much later. Running the migrations here means the code and the
// schema always agree: the process refuses to serve traffic if it
// cannot bring the schema up to date.
//
// Drizzle's postgres migrator applies the batch in a transaction and
// records each one in the `drizzle` schema — the same table
// `drizzle-kit migrate` writes, so the two paths never fight over what
// has already been applied.
export async function runMigrations() {
    await migrate(db, { migrationsFolder });
}
