import { and, asc, desc, eq, ilike, or, sql } from "drizzle-orm"
import { db } from "../../db/index.js"
import { escapeLike } from "../../lib/like.js"
import {
  assetTable,
  organizationTable,
  organizationUserTable,
  userTable,
} from "../../db/schema.js"
import { publicAvatarUrl } from "../upload/cloudinary.js"

export async function createOrganization(userId: string, name: string) {
  const createdOrg = await db.transaction(async (tx) => {
    const [newOrg] = await tx
      .insert(organizationTable)
      .values({
        name,
        ownerId: userId,
      })
      .returning({
        id: organizationTable.id,
        name: organizationTable.name,
      })

    await tx.insert(organizationUserTable).values({
      organizationId: newOrg.id,
      userId,
      role: "admin",
    })

    return newOrg
  })
  return createdOrg
}

export async function getMembership(userId: string, organizationId: string) {
  return db.query.organizationUserTable.findFirst({
    where: and(
      eq(organizationUserTable.userId, userId),
      eq(organizationUserTable.organizationId, organizationId)
    ),
    with: {
      organization: true,

    },
    columns: {
      organizationId: false
    }
  })
}

// Mirrors hireflow's getOrganizations: every org the user belongs to,
// most-recent-first. Only what the org switcher reads is sent — the
// caller's role, whether they own the org, and the org's id + name;
// membership/org timestamps and the raw ownerId never leave the
// server. Powers the org switcher (OrganizationsPopover) and
// leave/delete flows that pick the next org from this list.
export async function getOrganizations(userId: string) {
  const rows = await db.query.organizationUserTable.findMany({
    where: eq(organizationUserTable.userId, userId),
    orderBy: desc(organizationUserTable.createdAt),
    columns: {
      organizationId: false,
      userId: false,
      createdAt: false,
      updatedAt: false,
    },
    with: {
      organization: {
        columns: {
          id: true,
          name: true,
          ownerId: true,
        },
      },
    },
  })
  return rows.map((row) => ({
    role: row.role,
    isOwner: row.organization.ownerId === userId,
    organization: {
      id: row.organization.id,
      name: row.organization.name,
    },
  }))
}

export async function updateOrganization(
  organizationId: string,
  name: string
) {
  const [updatedOrganization] = await db
    .update(organizationTable)
    .set({ name })
    .where(eq(organizationTable.id, organizationId))
    .returning({
      id: organizationTable.id,
      name: organizationTable.name,
    })
  return updatedOrganization
}

// Mirrors hireflow's organization.getPermissions: flags derived per request
// from membership, so the frontend can gate UI (edit name, invites,
// member actions, danger zone, jobs, applications) without duplicating
// role logic client-side.
export function getOrgPermissions(membership: {
  role: "admin" | "user"
  userId: string
  organization: { ownerId: string }
}) {
  const isOwner = membership.userId === membership.organization.ownerId
  const isAdmin = membership.role === "admin"
  return {
    canRemoveAdmins: isOwner,
    canRemoveUsers: isAdmin,
    canPromoteUsers: isAdmin,
    canDemoteAdmins: isOwner,
    canDeleteOrganization: isOwner,
    canTransferOwnership: isOwner,
    canLeave: !isOwner,
    canEditName: isOwner,
    canInvite: isAdmin,
    canCreateJob: isAdmin,
    canEditJob: isAdmin,
    canDeleteJob: isAdmin,
    canCreateApplication: isAdmin,
    // Sharing the public apply link is admin/owner-only: it advertises the
    // org's hiring pipeline externally, a power app moderators shouldn't have.
    // `|| isOwner` guards the degenerate owner-with-"user"-role membership.
    canShareJob: isAdmin || isOwner,
  }
}

// Mirrors hireflow's searchOrganizationMembers: members of the org whose
// name or email contains `query` (empty query matches everyone), sorted by
// name A-Z (case-insensitive, email as tie-breaker). The nested user
// projection matches what the member list + transfer combobox render.
export async function searchOrganizationMembers(
  organizationId: string,
  query: string
) {
  // Wildcard-escaped so %, _ and \ in the query match literally,
  // same as the jobs/candidates searches.
  const qPattern = `%${escapeLike(query)}%`
  const rows = await db
    .select({
      role: organizationUserTable.role,
      createdAt: organizationUserTable.createdAt,
      updatedAt: organizationUserTable.updatedAt,
      organizationId: organizationUserTable.organizationId,
      user: {
        id: userTable.id,
        name: userTable.name,
        email: userTable.email,
        emailVerified: userTable.emailVerified,
        image: userTable.image,
        // Only the id: the browser uses it as the "has an avatar" flag and
        // the image version, same as the session user. The picture itself
        // is served by GET /:organizationId/members/:memberId/avatar.
        avatarAssetId: userTable.avatarAssetId,
        createdAt: userTable.createdAt,
        updatedAt: userTable.updatedAt,
      },
    })
    .from(organizationUserTable)
    .innerJoin(userTable, eq(userTable.id, organizationUserTable.userId))
    .where(
      and(
        eq(organizationUserTable.organizationId, organizationId),
        or(
          ilike(userTable.name, qPattern),
          ilike(userTable.email, qPattern)
        )
      )
    )
    .orderBy(
      asc(sql`lower(${userTable.name})`),
      asc(sql`lower(${userTable.email})`)
    )

  // Flag the owner's row instead of sending the org's ownerId: the
  // member list only needs "is this row the owner" for its badge.
  const [org] = await db
    .select({ ownerId: organizationTable.ownerId })
    .from(organizationTable)
    .where(eq(organizationTable.id, organizationId))
    .limit(1)

  return rows.map((row) => ({
    ...row,
    isOwner: row.user.id === org?.ownerId,
  }))
}

// Avatar URL for one member, or null when the target is not a member of
// this organization or has no avatar. Joining through the membership row
// keeps an org member from pulling any arbitrary user's picture by id.
// The URL is built on read from the asset row, like getUserAvatarUrl.
export async function getOrganizationMemberAvatarUrl(
  organizationId: string,
  memberUserId: string,
  size = 256
) {
  const [row] = await db
    .select({ assetKey: assetTable.assetKey })
    .from(organizationUserTable)
    .innerJoin(userTable, eq(userTable.id, organizationUserTable.userId))
    .leftJoin(assetTable, eq(userTable.avatarAssetId, assetTable.id))
    .where(
      and(
        eq(organizationUserTable.organizationId, organizationId),
        eq(organizationUserTable.userId, memberUserId)
      )
    )
    .limit(1)

  return row?.assetKey ? publicAvatarUrl(row.assetKey, size) : null
}

export type RemoveOrganizationMemberResult =
  | { state: "ok"; organizationId: string; organizationName: string }
  | { state: "not_found" }
  | {
      state: "forbidden"
      reason: "target_is_owner" | "target_is_admin" | "caller_not_admin"
    }

// Every guarded membership mutation below locks rows in the same order —
// the organization row first, then the membership row — and re-reads
// ownerId/role inside the transaction. That serializes ownership decisions:
// a request that snapshotted membership in middleware cannot act on stale
// owner/role state, because a concurrent transfer/demote/remove/leave
// either commits first (and is seen by the re-read) or waits on the lock.
export async function removeOrganizationMemberTx(
  organizationId: string,
  memberId: string,
  callerId: string
): Promise<RemoveOrganizationMemberResult> {
  return db.transaction(async (tx) => {
    const [org] = await tx
      .select({
        ownerId: organizationTable.ownerId,
        name: organizationTable.name,
      })
      .from(organizationTable)
      .where(eq(organizationTable.id, organizationId))
      .for("update")
      .limit(1)

    if (!org) return { state: "not_found" }

    // Re-read the caller under the org lock: a non-owner admin whose
    // membership was demoted or removed after the middleware snapshot
    // must not be able to delete regular members on stale authorization.
    // (Admin targets still additionally require current ownership below.)
    const [caller] = await tx
      .select({ role: organizationUserTable.role })
      .from(organizationUserTable)
      .where(
        and(
          eq(organizationUserTable.organizationId, organizationId),
          eq(organizationUserTable.userId, callerId)
        )
      )
      .for("update")
      .limit(1)

    if (!caller || caller.role !== "admin")
      return { state: "forbidden", reason: "caller_not_admin" }

    const [target] = await tx
      .select({ role: organizationUserTable.role })
      .from(organizationUserTable)
      .where(
        and(
          eq(organizationUserTable.organizationId, organizationId),
          eq(organizationUserTable.userId, memberId)
        )
      )
      .for("update")
      .limit(1)

    if (!target) return { state: "not_found" }
    if (memberId === org.ownerId)
      return { state: "forbidden", reason: "target_is_owner" }
    if (target.role === "admin" && org.ownerId !== callerId)
      return { state: "forbidden", reason: "target_is_admin" }

    const [removed] = await tx
      .delete(organizationUserTable)
      .where(
        and(
          eq(organizationUserTable.organizationId, organizationId),
          eq(organizationUserTable.userId, memberId)
        )
      )
      .returning({ organizationId: organizationUserTable.organizationId })

    return removed
      ? {
          state: "ok",
          organizationId: removed.organizationId,
          organizationName: org.name,
        }
      : { state: "not_found" }
  })
}

export type LeaveOrganizationMemberResult =
  | { state: "ok"; organizationId: string; organizationName: string }
  | { state: "not_found" }
  | { state: "forbidden"; reason: "caller_is_owner" }

// Leave with the same lock discipline as remove: the org row is locked
// first and ownership re-checked inside the transaction, so a leave that
// started before a transfer cannot delete the new owner's membership.
export async function leaveOrganizationMemberTx(
  organizationId: string,
  userId: string
): Promise<LeaveOrganizationMemberResult> {
  return db.transaction(async (tx) => {
    const [org] = await tx
      .select({
        ownerId: organizationTable.ownerId,
        name: organizationTable.name,
      })
      .from(organizationTable)
      .where(eq(organizationTable.id, organizationId))
      .for("update")
      .limit(1)

    if (!org) return { state: "not_found" }
    if (org.ownerId === userId)
      return { state: "forbidden", reason: "caller_is_owner" }

    const [removed] = await tx
      .delete(organizationUserTable)
      .where(
        and(
          eq(organizationUserTable.organizationId, organizationId),
          eq(organizationUserTable.userId, userId)
        )
      )
      .returning({ organizationId: organizationUserTable.organizationId })

    return removed
      ? {
          state: "ok",
          organizationId: removed.organizationId,
          organizationName: org.name,
        }
      : { state: "not_found" }
  })
}

export type PromoteOrganizationMemberResult =
  | { state: "ok"; member: typeof organizationUserTable.$inferSelect }
  | { state: "not_found" }
  | { state: "forbidden"; reason: "caller_not_admin" }

// Promote under the org lock: the caller's admin status is re-read inside
// the transaction, so a promote authorized from a middleware snapshot
// cannot land after the caller was demoted or removed. Lock order matches
// the other guarded mutations (org row, then membership rows). An
// already-admin target is an idempotent no-op rather than a re-write.
export async function promoteOrganizationMemberTx(
  organizationId: string,
  callerId: string,
  memberId: string
): Promise<PromoteOrganizationMemberResult> {
  return db.transaction(async (tx) => {
    const [org] = await tx
      .select({ id: organizationTable.id })
      .from(organizationTable)
      .where(eq(organizationTable.id, organizationId))
      .for("update")
      .limit(1)

    if (!org) return { state: "not_found" }

    const [caller] = await tx
      .select({ role: organizationUserTable.role })
      .from(organizationUserTable)
      .where(
        and(
          eq(organizationUserTable.organizationId, organizationId),
          eq(organizationUserTable.userId, callerId)
        )
      )
      .for("update")
      .limit(1)

    if (!caller || caller.role !== "admin")
      return { state: "forbidden", reason: "caller_not_admin" }

    const [target] = await tx
      .select()
      .from(organizationUserTable)
      .where(
        and(
          eq(organizationUserTable.organizationId, organizationId),
          eq(organizationUserTable.userId, memberId)
        )
      )
      .for("update")
      .limit(1)

    if (!target) return { state: "not_found" }
    if (target.role === "admin") return { state: "ok", member: target }

    const [promotedUser] = await tx
      .update(organizationUserTable)
      .set({ role: "admin" })
      .where(
        and(
          eq(organizationUserTable.organizationId, organizationId),
          eq(organizationUserTable.userId, memberId)
        )
      )
      .returning()

    return promotedUser
      ? { state: "ok", member: promotedUser }
      : { state: "not_found" }
  })
}

export type DemoteOrganizationMemberResult =
  | { state: "ok"; member: typeof organizationUserTable.$inferSelect }
  | { state: "not_found" }
  | { state: "forbidden"; reason: "caller_not_owner" | "target_is_owner" }

// Demote under the org lock: ownership is re-checked inside the transaction,
// so a demote racing a transfer can never set the new owner's role to "user".
export async function demoteOrganizationMemberTx(
  organizationId: string,
  callerId: string,
  memberId: string
): Promise<DemoteOrganizationMemberResult> {
  return db.transaction(async (tx) => {
    const [org] = await tx
      .select({ ownerId: organizationTable.ownerId })
      .from(organizationTable)
      .where(eq(organizationTable.id, organizationId))
      .for("update")
      .limit(1)

    if (!org) return { state: "not_found" }
    if (org.ownerId !== callerId)
      return { state: "forbidden", reason: "caller_not_owner" }
    if (memberId === org.ownerId)
      return { state: "forbidden", reason: "target_is_owner" }

    const [target] = await tx
      .select({ userId: organizationUserTable.userId })
      .from(organizationUserTable)
      .where(
        and(
          eq(organizationUserTable.organizationId, organizationId),
          eq(organizationUserTable.userId, memberId)
        )
      )
      .for("update")
      .limit(1)

    if (!target) return { state: "not_found" }

    const [demotedUser] = await tx
      .update(organizationUserTable)
      .set({ role: "user" })
      .where(
        and(
          eq(organizationUserTable.organizationId, organizationId),
          eq(organizationUserTable.userId, memberId)
        )
      )
      .returning()

    return demotedUser
      ? { state: "ok", member: demotedUser }
      : { state: "not_found" }
  })
}

export type TransferOrganizationOwnershipResult =
  | {
      state: "ok"
      organizationId: string
      organizationName: string
      newOwnerName: string
      newOwnerId: string
    }
  | {
      state: "not_found"
      reason: "organization_not_found" | "member_not_found"
    }
  | { state: "forbidden"; reason: "caller_not_owner" }

// Hands ownership to the new owner
// (promoting their membership to admin in the same transaction) and
// returns the names the client toasts with. The org row is locked first
// and both caller ownership and target membership are re-verified under
// lock before anything is written, so ownership can never land on a user
// who left (or was removed) after the route's check.
export async function transferOrganizationOwnership(
  organizationId: string,
  callerId: string,
  newOwnerId: string
): Promise<TransferOrganizationOwnershipResult> {
  return db.transaction(async (tx) => {
    const [org] = await tx
      .select({ id: organizationTable.id, ownerId: organizationTable.ownerId })
      .from(organizationTable)
      .where(eq(organizationTable.id, organizationId))
      .for("update")
      .limit(1)

    if (!org)
      return { state: "not_found", reason: "organization_not_found" }
    if (org.ownerId !== callerId)
      return { state: "forbidden", reason: "caller_not_owner" }

    const [target] = await tx
      .select({ userId: organizationUserTable.userId })
      .from(organizationUserTable)
      .where(
        and(
          eq(organizationUserTable.organizationId, organizationId),
          eq(organizationUserTable.userId, newOwnerId)
        )
      )
      .for("update")
      .limit(1)

    if (!target)
      return { state: "not_found", reason: "member_not_found" }

    const [updatedOrg] = await tx
      .update(organizationTable)
      .set({ ownerId: newOwnerId })
      .where(
        and(
          eq(organizationTable.id, organizationId),
          eq(organizationTable.ownerId, callerId)
        )
      )
      .returning({
        id: organizationTable.id,
        name: organizationTable.name,
      })

    // Unreachable while the locks above are held (both rows verified under
    // lock, nothing writes between check and update); throwing rolls back
    // rather than committing a half-applied transfer.
    if (!updatedOrg) throw new Error("Organization vanished during transfer")

    const [promoted] = await tx
      .update(organizationUserTable)
      .set({ role: "admin" })
      .where(
        and(
          eq(organizationUserTable.organizationId, organizationId),
          eq(organizationUserTable.userId, newOwnerId)
        )
      )
      .returning({ userId: organizationUserTable.userId })

    if (!promoted) throw new Error("Target membership vanished during transfer")

    const user = await tx.query.userTable.findFirst({
      where: eq(userTable.id, newOwnerId),
      columns: { name: true, id: true },
    })

    return {
      state: "ok",
      organizationId: updatedOrg.id,
      organizationName: updatedOrg.name,
      newOwnerName: user!.name,
      newOwnerId: user!.id,
    }
  })
}

export type DeleteOrganizationResult =
  | { state: "ok"; id: string; name: string }
  | { state: "not_found" }
  | { state: "forbidden"; reason: "caller_not_owner" }

// Delete under the org lock: the org row is locked and ownership re-checked
// inside the transaction, so a delete authorized from a middleware snapshot
// cannot land after ownership has been transferred to someone else. This
// also gives already-deleted orgs an exact not_found instead of an empty
// success. Child rows (jobs, candidates, memberships, invites) cascade.
export async function deleteOrganization(
  organizationId: string,
  callerId: string
): Promise<DeleteOrganizationResult> {
  return db.transaction(async (tx) => {
    const [org] = await tx
      .select({ ownerId: organizationTable.ownerId })
      .from(organizationTable)
      .where(eq(organizationTable.id, organizationId))
      .for("update")
      .limit(1)

    if (!org) return { state: "not_found" }
    if (org.ownerId !== callerId)
      return { state: "forbidden", reason: "caller_not_owner" }

    const [deletedOrganization] = await tx
      .delete(organizationTable)
      .where(eq(organizationTable.id, organizationId))
      .returning({
        id: organizationTable.id,
        name: organizationTable.name,
      })

    return deletedOrganization
      ? { state: "ok", id: deletedOrganization.id, name: deletedOrganization.name }
      : { state: "not_found" }
  })
}

export type OrgPermissions = ReturnType<typeof getOrgPermissions>
