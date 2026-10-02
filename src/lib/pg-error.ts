// Postgres unique-violation (SQLSTATE 23505) detector.
//
// Drizzle wraps the driver error: `drizzle-orm` throws `DrizzleQueryError`
// with the real driver error on `.cause`, so checking only `err.code`
// misses the code and the request falls through to the global 500 handler.
// `@neondatabase/serverless` throws `NeonDbError` (with `.code`,
// `.constraint`, and a nested `.sourceError`), so walk the `cause` chain.
export function isUniqueViolation(err: unknown): boolean {
  let current: unknown = err
  const seen = new Set<unknown>()

  for (let depth = 0; depth < 5; depth++) {
    if (typeof current !== "object" || current === null || seen.has(current)) {
      return false
    }
    seen.add(current)

    const record = current as Record<string, unknown>

    if (typeof record.code === "string" && record.code === "23505") {
      return true
    }

    // Fallback when a driver strips `.code` but keeps the PG message.
    if (typeof record.message === "string" && /duplicate key value violates unique constraint/i.test(record.message)) {
      return true
    }

    const next =
      record.cause ??
      record.sourceError ??
      (record as { inner?: unknown }).inner

    if (typeof next !== "object" || next === null) {
      return false
    }
    current = next
  }

  return false
}
