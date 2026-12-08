import { Hono } from "hono"
import { sValidator } from "@hono/standard-validator"
import { HTTPException } from "hono/http-exception"
import { eq } from "drizzle-orm"
import { auth } from "../auth/auth.js"
import {
  getBootstrap,
  getUserAvatarUrl,
  removeUserAvatar,
  setUserAvatar,
} from "./user.service.js"
import { requireAuth, type AuthEnv } from "../auth/session.middleware.js"
import { validationHook } from "../../lib/validation-error.js"
import {
  assertUploadContentType,
  assertUploadSize,
  avatarUploadSignatureSchema,
} from "../upload/upload.schema.js"
import {
  createUserAvatarSignature,
  destroyAsset,
  isAvatarKeyForUser,
} from "../upload/cloudinary.js"
import { setAvatarSchema } from "./user.schema.js"
import { db } from "../../db/index.js"
import { assetTable } from "../../db/schema.js"

// Mounted at /api/me in app.ts.
//   bootstrap        (optional auth) -> GET    /bootstrap
//   get avatar       (requireAuth)   -> GET    /avatar
//   set avatar       (requireAuth)   -> PUT    /avatar          { publicId, ... }
//   remove avatar    (requireAuth)   -> DELETE /avatar
//   avatar signature (requireAuth)   -> POST   /avatar/signature -> 201
//
// Avatars are user-owned, not org-owned: the profile menu renders outside an
// organization too, so the signature is scoped to the user id and stored
// under hireflow/users/<userId>/avatars/. The asset row is the source of
// truth; `user.avatar_asset_id` is the only reference, and the delivery URL
// is built on read by `publicAvatarUrl`.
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

    const [{ defaultOrganizationId, organizationCount }, avatarUrl] =
      await Promise.all([
        getBootstrap(session.user.id),
        getUserAvatarUrl(session.user.id),
      ])

    return c.json(
      {
        user: {
          id: session.user.id,
          name: session.user.name,
          email: session.user.email,
          image: session.user.image ?? null,
          avatarUrl,
        },
        defaultOrganizationId,
        organizationCount,
      },
      200
    )
  })
  .get("/avatar", requireAuth, async (c) => {
    const user = c.get("user")!
    return c.json({ avatarUrl: await getUserAvatarUrl(user.id) }, 200)
  })
  .put(
    "/avatar",
    requireAuth,
    sValidator("json", setAvatarSchema, validationHook),
    async (c) => {
      const user = c.get("user")!
      const input = c.req.valid("json")

      if (!isAvatarKeyForUser(input.publicId, user.id)) {
        throw new HTTPException(400, { message: "Invalid avatar key" })
      }

      const { avatarUrl, previous } = await setUserAvatar(user.id, input)

      if (previous) {
        // Cloudinary first (external), then drop the orphaned row. A failed
        // destroy only leaves a small orphaned file, never a broken avatar.
        await destroyAsset(previous.assetKey, "image", "upload").catch(
          () => {}
        )
        await db.delete(assetTable).where(eq(assetTable.id, previous.id))
      }

      return c.json({ avatarUrl }, 200)
    }
  )
  .delete("/avatar", requireAuth, async (c) => {
    const user = c.get("user")!
    const asset = await removeUserAvatar(user.id)

    if (asset) {
      await destroyAsset(asset.assetKey, "image", "upload").catch(() => {})
      await db.delete(assetTable).where(eq(assetTable.id, asset.id))
    }

    return c.json({ avatarUrl: null }, 200)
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
