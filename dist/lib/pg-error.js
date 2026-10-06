// Postgres SQLSTATE detector.
//
// Drizzle wraps the driver error: `drizzle-orm` throws `DrizzleQueryError`
// with the real driver error on `.cause`, so checking only `err.code`
// misses the code and the request falls through to the global 500 handler.
// `@neondatabase/serverless` throws `NeonDbError` (with `.code`,
// `.constraint`, and a nested `.sourceError`), so walk the `cause` chain.
function getPgErrorCode(err) {
    let current = err;
    const seen = new Set();
    for (let depth = 0; depth < 5; depth++) {
        if (typeof current !== "object" || current === null || seen.has(current)) {
            return undefined;
        }
        seen.add(current);
        const record = current;
        if (typeof record.code === "string") {
            return record.code;
        }
        const next = record.cause ??
            record.sourceError ??
            record.inner;
        if (typeof next !== "object" || next === null) {
            return undefined;
        }
        current = next;
    }
    return undefined;
}
export function isUniqueViolation(err) {
    if (getPgErrorCode(err) === "23505")
        return true;
    // Fallback when a driver strips `.code` but keeps the PG message.
    let current = err;
    const seen = new Set();
    for (let depth = 0; depth < 5; depth++) {
        if (typeof current !== "object" || current === null || seen.has(current)) {
            return false;
        }
        seen.add(current);
        const record = current;
        if (typeof record.message === "string" && /duplicate key value violates unique constraint/i.test(record.message)) {
            return true;
        }
        const next = record.cause ??
            record.sourceError ??
            record.inner;
        if (typeof next !== "object" || next === null)
            return false;
        current = next;
    }
    return false;
}
// FK violation (SQLSTATE 23503) — parent row missing/deleted between the
// existence check and the insert, or a stale client-supplied id.
export function isForeignKeyViolation(err) {
    return getPgErrorCode(err) === "23503";
}
