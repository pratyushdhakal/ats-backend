import { count, desc, eq } from "drizzle-orm"
import { HTTPException } from "hono/http-exception"
import { db } from "../../db/index.js"
import {
  assetTable,
  organizationUserTable,
  userTable,
} from "../../db/schema.js"
import { publicAvatarUrl } from "../upload/cloudinary.js"

export async function getBootstrap(userId: string) {
  const [countRow, latest] = await Promise.all([
    db
      .select({ count: count() })
      .from(organizationUserTable)
      .where(eq(organizationUserTable.userId, userId)),
    db.query.organizationUserTable.findFirst({
      where: eq(organizationUserTable.userId, userId),
      orderBy: desc(organizationUserTable.createdAt),
      columns: { organizationId: true },
    }),
  ])

  return {
    defaultOrganizationId: latest?.organizationId ?? null,
    organizationCount: countRow[0]?.count ?? 0,
  }
}

// Avatar reads always go through the asset row: the user table holds only the
// FK, and the URL is built here so no delivery detail is stored in the DB.
export async function getUserAvatarUrl(userId: string) {
  const [row] = await db
    .select({ assetKey: assetTable.assetKey })
    .from(userTable)
    .leftJoin(assetTable, eq(userTable.avatarAssetId, assetTable.id))
    .where(eq(userTable.id, userId))
    .limit(1)

  return row?.assetKey ? publicAvatarUrl(row.assetKey) : null
}

export type SetAvatarInput = {
  publicId: string
  bytes?: number
  filename?: string | null
}

// Writes the asset row and points the user at it in one transaction. Returns
// the previous asset (if any) so the route can destroy it after the commit —
// Cloudinary calls must not happen inside a DB transaction.
export async function setUserAvatar(userId: string, input: SetAvatarInput) {
  return db.transaction(async (tx) => {
    const [user] = await tx
      .select({ avatarAssetId: userTable.avatarAssetId })
      .from(userTable)
      .where(eq(userTable.id, userId))
      .for("update")
      .limit(1)

    if (!user) throw new HTTPException(404, { message: "User not found" })

    let previous: { id: string; assetKey: string } | null = null
    if (user.avatarAssetId) {
      const [current] = await tx
        .select({ id: assetTable.id, assetKey: assetTable.assetKey })
        .from(assetTable)
        .where(eq(assetTable.id, user.avatarAssetId))
        .limit(1)

      // A retry of the same upload must not create a second asset row.
      if (current?.assetKey === input.publicId) {
        return { avatarUrl: publicAvatarUrl(current.assetKey), previous: null }
      }
      previous = current ?? null
    }

    const [asset] = await tx
      .insert(assetTable)
      .values({
        assetKey: input.publicId,
        assetBytes: input.bytes ?? null,
        assetFilename: input.filename ?? null,
        resourceType: "image",
        deliveryType: "upload",
      })
      .returning()

    await tx
      .update(userTable)
      .set({
        avatarAssetId: asset.id,
        // Clear any legacy URL from the pre-asset implementation so
        // `user.image` never disagrees with the asset table.
        image: null,
      })
      .where(eq(userTable.id, userId))

    return { avatarUrl: publicAvatarUrl(input.publicId), previous }
  })
}

export async function removeUserAvatar(userId: string) {
  return db.transaction(async (tx) => {
    const [user] = await tx
      .select({ avatarAssetId: userTable.avatarAssetId })
      .from(userTable)
      .where(eq(userTable.id, userId))
      .for("update")
      .limit(1)

    if (!user?.avatarAssetId) return null

    const [asset] = await tx
      .select({ id: assetTable.id, assetKey: assetTable.assetKey })
      .from(assetTable)
      .where(eq(assetTable.id, user.avatarAssetId))
      .limit(1)

    await tx
      .update(userTable)
      .set({ avatarAssetId: null, image: null })
      .where(eq(userTable.id, userId))

    return asset ?? null
  })
}
