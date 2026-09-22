import { and, eq, ne, sql } from "drizzle-orm"
import { createHash } from "node:crypto"
import { db } from "../../db/index.js"
import { userTable, verification } from "../../db/schema.js"

export async function findUserByEmail(email: string) {
  return db.query.userTable.findFirst({
    where: eq(userTable.email, email),
    columns: { id: true },
  })
}

function hashMagicLinkToken(token: string) {
  return createHash("sha256").update(token).digest("base64url")
}

export async function deleteMagicLinkTokens(email: string, currentToken: string) {
  const currentIdentifier = hashMagicLinkToken(currentToken)
  await db
    .delete(verification)
    .where(
      and(
        sql`lower(btrim(${verification.value}::jsonb->>'email')) = lower(btrim(${email}))`,
        ne(verification.identifier, currentIdentifier)
      )
    )
}
