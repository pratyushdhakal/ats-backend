import { Hono } from "hono"
import { sValidator } from "@hono/standard-validator"
import { validationHook } from "../../lib/validation-error.js"
import { orgUser, type OrgEnv } from "../organization/organization.middleware.js"
import { createUploadSignature } from "./cloudinary.js"
import {
  assertUploadContentType,
  assertUploadSize,
  uploadSignatureSchema,
} from "./upload.schema.js"

// Mounted at /api/organizations/:organizationId/uploads in app.ts.
//   createSignature (orgUser) -> POST /signature -> 201 signed upload params
//
// The browser posts the file straight to Cloudinary with these params, so the
// Worker never buffers a 10 MB body and Vercel/Next body limits don't apply.
// Size and content type are re-checked by the shared upload rules; the public
// apply/edit routes sign resumes through the same helpers.
export const uploadRoute = new Hono<OrgEnv>().post(
  "/signature",
  ...orgUser,
  sValidator("json", uploadSignatureSchema, validationHook),
  async (c) => {
    const input = c.req.valid("json")

    assertUploadSize(input.size)
    assertUploadContentType(input.target, input.contentType)

    const membership = c.get("membership")!
    return c.json(
      await createUploadSignature(
        membership.organization.id,
        input.target,
        input.contentType
      ),
      201
    )
  }
)
