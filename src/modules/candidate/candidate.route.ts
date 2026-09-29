import { Hono } from "hono"
import { sValidator } from "@hono/standard-validator"
import { HTTPException } from "hono/http-exception"
import { validationHook } from "../../lib/validation-error.js"
import {
  orgAdmin,
  type OrgEnv,
} from "../organization/organization.middleware.js"
import { createCandidateSchema } from "./candidate.schema.js"
import { createCandidate } from "./candidate.service.js"

// Mounted at /api/organizations/:organizationId/candidates in app.ts.
//   createCandidate (orgAdmin) -> POST / -> 201 candidate
// Validation failures -> 400 { message, errors } (RHF-compatible).
// Duplicate email in org -> 409, unauthenticated -> 401, non-admin -> 403.
export const candidateRoute = new Hono<OrgEnv>().post(
  "/",
  ...orgAdmin,
  sValidator("json", createCandidateSchema, validationHook),
  async (c) => {
    const membership = c.get("membership")!
    const input = c.req.valid("json")
    try {
      const candidate = await createCandidate(
        membership.organization.id,
        input
      )
      return c.json(candidate, 201)
    } catch (err) {
      if (err instanceof HTTPException) throw err
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code: unknown }).code)
          : ""
      if (code === "23505") {
        throw new HTTPException(409, {
          message:
            "A candidate with this email already exists in this organization",
        })
      }
      throw err
    }
  }
)
