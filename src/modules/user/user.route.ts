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
//   get avatar       (requireAuth)   -> GET    /avatar?size=64|128|256|512
//                                       302 to Cloudinary (404 when unset)
//   set avatar       (requireAuth)   -> PUT    /avatar          { publicId, ... }
//   remove avatar    (requireAuth)   -> DELETE /avatar
//   avatar signature (requireAuth)   -> POST   /avatar/signature -> 201
//
// Avatars are user-owned, not org-owned: the profile menu renders outside an
// organization too, so the signature is scoped to the user id and stored
// under hireflow/users/<userId>/avatars/. The asset row is the source of
// truth; `user.avatar_asset_id` is the only reference, and the delivery URL
// is built on read by `publicAvatarUrl`.
//
// GET redirects instead of returning JSON so the browser can put the URL
// straight into <img src>/srcSet — no fetch, no blob. The redirect is
// user-specific, so it is `private` and versioned by the caller's `v` query
// (the asset id); a new upload changes the URL and busts the cache.
const AVATAR_SIZES = [64, 128, 256, 512] as const
type AvatarSize = (typeof AVATAR_SIZES)[number]

function parseAvatarSize(raw: string | undefined): AvatarSize {
  if (!raw) return 256
  const size = Number(raw)
  if (!AVATAR_SIZES.includes(size as AvatarSize)) {
    throw new HTTPException(400, { message: "Invalid avatar size" })
  }
  return size as AvatarSize
}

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
          // Only the id: the browser uses it as the image version and the
          // "has an avatar" flag. The URL is served by GET /avatar.
          avatarAssetId: session.user.avatarAssetId ?? null,
        },
        defaultOrganizationId,
        organizationCount,
      },
      200
    )
  })
  .get("/avatar", requireAuth, async (c) => {
    const user = c.get("user")!
    const size = parseAvatarSize(c.req.query("size"))
    const avatarUrl = await getUserAvatarUrl(user.id, size)

    if (!avatarUrl) {
      throw new HTTPException(404, { message: "No avatar" })
    }

    c.header("Cache-Control", "private, max-age=3600")
    return c.redirect(avatarUrl, 302)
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

      const { avatarAssetId, previous } = await setUserAvatar(user.id, input)

      if (previous) {
        // Cloudinary first (external), then drop the orphaned row. A failed
        // destroy only leaves a small orphaned file, never a broken avatar.
        await destroyAsset(previous.assetKey, "image", "upload").catch(
          () => {}
        )
        await db.delete(assetTable).where(eq(assetTable.id, previous.id))
      }

      return c.json({ avatarAssetId }, 200)
    }
  )
  .delete("/avatar", requireAuth, async (c) => {
    const user = c.get("user")!
    const asset = await removeUserAvatar(user.id)

    if (asset) {
      await destroyAsset(asset.assetKey, "image", "upload").catch(() => {})
      await db.delete(assetTable).where(eq(assetTable.id, asset.id))
    }

    return c.json({ avatarAssetId: null }, 200)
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
