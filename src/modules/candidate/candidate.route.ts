import { Hono } from "hono"
import { sValidator } from "@hono/standard-validator"
import { HTTPException } from "hono/http-exception"
import { validationHook } from "../../lib/validation-error.js"
import { isUniqueViolation } from "../../lib/pg-error.js"
import {
  orgAdmin,
  orgUser,
  type OrgEnv,
} from "../organization/organization.middleware.js"
import {
  candidateIdRouteParamSchema,
  createCandidateSchema,
  getCandidatesQuerySchema,
  updateCandidateSchema,
} from "./candidate.schema.js"
import {
  createCandidate,
  deleteCandidate,
  getCandidates,
  updateCandidate,
} from "./candidate.service.js"

// Mounted at /api/organizations/:organizationId/candidates in app.ts.
//   getCandidates   (orgUser)  -> GET    / (?excludeJobId=) -> 200 candidates
//   createCandidate (orgAdmin) -> POST   /              -> 201 candidate
//   updateCandidate (orgAdmin) -> PUT    /:candidateId  -> 200 candidate
//   deleteCandidate (orgAdmin) -> DELETE /:candidateId  -> 200 candidate
// Validation failures -> 400 { message, errors } (RHF-compatible).
// Duplicate email in org -> 409 { message, errors: { email } }, so the
// frontend can map it to an inline field error via setBackendFieldErrors.
// Unauthenticated -> 401, non-member / non-admin -> 403, unknown id -> 404.
const DUPLICATE_EMAIL_MESSAGE =
  "A candidate with this email already exists in this organization"

export const candidateRoute = new Hono<OrgEnv>()
  .get(
    "/",
    ...orgUser,
    sValidator("query", getCandidatesQuerySchema, validationHook),
    async (c) => {
      const membership = c.get("membership")!
      const filter = c.req.valid("query")
      const candidates = await getCandidates(
        membership.organization.id,
        filter
      )
      return c.json(candidates, 200)
    }
  )

  .post(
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
        // Drizzle wraps the Neon PG error in DrizzleQueryError.cause,
        // so check the whole chain — not just err.code — for 23505.
        if (isUniqueViolation(err)) {
          return c.json(
            {
              message: DUPLICATE_EMAIL_MESSAGE,
              errors: {
                email: {
                  message: DUPLICATE_EMAIL_MESSAGE,
                  type: "conflict",
                },
              },
            },
            409
          )
        }
        throw err
      }
    }
  )

  .put(
    "/:candidateId",
    ...orgAdmin,
    sValidator("param", candidateIdRouteParamSchema, validationHook),
    sValidator("json", updateCandidateSchema, validationHook),
    async (c) => {
      const membership = c.get("membership")!
      const { candidateId } = c.req.valid("param")
      const input = c.req.valid("json")
      const updated = await updateCandidate(
        membership.organization.id,
        candidateId,
        input
      )
      if (!updated) {
        throw new HTTPException(404, { message: "Candidate not found" })
      }
      return c.json(updated, 200)
    }
  )

  .delete(
    "/:candidateId",
    ...orgAdmin,
    sValidator("param", candidateIdRouteParamSchema, validationHook),
    async (c) => {
      const membership = c.get("membership")!
      const { candidateId } = c.req.valid("param")
      const deleted = await deleteCandidate(
        membership.organization.id,
        candidateId
      )
      if (!deleted) {
        throw new HTTPException(404, { message: "Candidate not found" })
      }
      return c.json(deleted, 200)
    }
  )
