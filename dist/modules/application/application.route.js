import { Hono } from "hono";
import { sValidator } from "@hono/standard-validator";
import { HTTPException } from "hono/http-exception";
import { validationHook } from "../../lib/validation-error.js";
import { isForeignKeyViolation, isUniqueViolation } from "../../lib/pg-error.js";
import { orgAdmin, } from "../organization/organization.middleware.js";
import { createApplicationSchema } from "./application.schema.js";
import { createApplication } from "./application.service.js";
// REST replacement for hireflow's tRPC `applications.createApplication`
// (Link Candidate dialog). Mounted at
// /api/organizations/:organizationId/applications in app.ts.
//   createApplication (orgAdmin) -> POST / -> 201 application + job + candidate
// Validation failures -> 400 { message, errors } (RHF-compatible).
// Duplicate link -> 409 { message } (dialog shows a toast, no field error).
// Unauthenticated -> 401, non-member / non-admin -> 403, unknown or
// cross-org job/candidate id -> 404.
const DUPLICATE_LINK_MESSAGE = "This candidate is already linked to this job";
export const applicationRoute = new Hono().post("/", ...orgAdmin, sValidator("json", createApplicationSchema, validationHook), async (c) => {
    const membership = c.get("membership");
    const input = c.req.valid("json");
    let application;
    try {
        application = await createApplication(membership.organization.id, input);
    }
    catch (err) {
        if (isUniqueViolation(err)) {
            return c.json({ message: DUPLICATE_LINK_MESSAGE }, 409);
        }
        // Parent deleted after the tx's SELECT but before the INSERT.
        if (isForeignKeyViolation(err)) {
            throw new HTTPException(404, {
                message: "Job or candidate not found",
            });
        }
        throw err;
    }
    if (!application) {
        throw new HTTPException(404, {
            message: "Job or candidate not found",
        });
    }
    return c.json(application, 201);
});
