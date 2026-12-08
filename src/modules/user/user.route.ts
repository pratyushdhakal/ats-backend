import { Hono } from "hono"
import { sValidator } from "@hono/standard-validator"
import { auth } from "../auth/auth.js"
import { getBootstrap } from "./user.service.js"
import { requireAuth, type AuthEnv } from "../auth/session.middleware.js"
import { validationHook } from "../../lib/validation-error.js"
import {
  assertUploadContentType,
  assertUploadSize,
  avatarUploadSignatureSchema,
} from "../upload/upload.schema.js"
import { createUserAvatarSignature } from "../upload/cloudinary.js"

// Mounted at /api/me in app.ts.
//   bootstrap        (optional auth) -> GET  /bootstrap
//   avatar signature (requireAuth)   -> POST /avatar/signature -> 201
//
// Avatars are user-owned, not org-owned: the profile menu renders outside an
// organization too, so the signature is scoped to the user id and stored
// under hireflow/users/<userId>/avatars/.
export const userRoute = new Hono<AuthEnv>()
  .get("/bootstrap", async (c) => {
    const session = await auth.api.getSession({
      headers: c.req.raw.headers,
    })

    if (!session?.user) {
      return c.json(
        { user: null, defaultOrganizationId: null, organizationCount: 0 },
        200
      )
    }

    const { defaultOrganizationId, organizationCount } = await getBootstrap(
      session.user.id
    )

    return c.json(
      {
        user: {
          id: session.user.id,
          name: session.user.name,
          email: session.user.email,
          image: session.user.image ?? null,
        },
        defaultOrganizationId,
        organizationCount,
      },
      200
    )
  })
  .post(
    "/avatar/signature",
    requireAuth,
    sValidator("json", avatarUploadSignatureSchema, validationHook),
    async (c) => {
      const user = c.get("user")!
      const input = c.req.valid("json")

      assertUploadSize(input.size)
      assertUploadContentType("avatar", input.contentType)

      return c.json(
        await createUserAvatarSignature(user.id, input.contentType),
        201
      )
    }
  )
