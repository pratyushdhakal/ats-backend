import { createHash } from "node:crypto"
import { randomBytes } from "node:crypto"

// Single-use emailed tokens (confirm / decline) and candidate session
// cookies all use the same recipe as auth.service.ts magic-link tokens:
// 32 random bytes -> 43-char base64url, stored only as sha256 -> base64url.
// Raw tokens are never persisted, so a DB leak contains nothing replayable.
export function generateToken() {
  return randomBytes(32).toString("base64url")
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("base64url")
}
