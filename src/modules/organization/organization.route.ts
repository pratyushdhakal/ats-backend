import { Hono } from "hono"
import { sValidator } from "@hono/standard-validator"
import { HTTPException } from "hono/http-exception"
import { requireAuth } from "../auth/session.middleware.js"
import { validationHook } from "../../lib/validation-error.js"
import {
  createOrganizationSchema,
  updateOrganizationSchema,
  deleteOrganizationSchema,
  leaveOrganizationSchema,
  getOrganizationMembersQuerySchema,
  transferOwnershipSchema,
} from "./organization.schema.js"
import {
  createOrganization,
  getOrganizations,
  getOrgPermissions,
  updateOrganization,
  deleteOrganization,
  searchOrganizationMembers,
  getOrganizationMemberAvatarUrl,
  removeOrganizationMemberTx,
  leaveOrganizationMemberTx,
  promoteOrganizationMemberTx,
  demoteOrganizationMemberTx,
  transferOrganizationOwnership,
} from "./organization.service.js"
import {
  orgAdmin,
  orgOwner,
  orgUser,
  type OrgEnv,
} from "./organization.middleware.js"

// tRPC-free replacement for hireflow's
// organization.createOrganization (used by OrganizationOnboardingForm).
// POST /api/organizations { organizationName } -> 201 { id, name }
// Validation failures -> 400 { message, errors: { organizationName: { message, type } } }
// Unauthenticated -> 401 { message: "Unauthorized" }
//
// GET /api/organizations -> 200 [{ role, isOwner, organization: { id, name } }]
// Mirrors hireflow's organization.getOrganizations (most-recent-first).
// Powers the org switcher + leave/delete flows that pick the next org.
// Unauthenticated -> 401.
//
// GET /api/organizations/:organizationId
// -> 200 { id, name, role, permissions }
// `ownerId`/`createdAt`/`updatedAt` are deliberately not sent: the
// frontend derives "is the caller the owner" from the owner-only
// permissions (canDeleteOrganization et al.), so exposing the raw
// owner id and org timestamps would be dead weight.
// `permissions` mirrors hireflow's organization.getPermissions (derived from
// membership per request), embedded here so the frontend needs one round trip
// instead of separate getOrganization + getPermissions queries.
// Unauthenticated -> 401, invalid id -> 404, non-member -> 403.
//
// GET /api/organizations/:organizationId/members?q=
// -> 200 [{ role, organizationId, createdAt, updatedAt, user }] sorted by
// member name A-Z (case-insensitive). Mirrors hireflow's
// searchOrganizationMembers (member-only). Powers the members sheet
// (debounced search) and the transfer-ownership picker (empty q = everyone).
//
// GET /api/organizations/:organizationId/members/:memberId/avatar?size=
// 64|128|256|512 (member-only) -> 302 to Cloudinary (404 when the target
// is not a member or has no avatar). Mirrors GET /api/me/avatar so the
// members list can put the URL straight into <img src>/srcSet; versioned
// by the caller's `v` query (the member's avatarAssetId).
//
// DELETE /api/organizations/:organizationId/members/:memberId (admin only)
// -> 200 { organizationId, organizationName }
// Mirrors removeOrgUser: removing yourself or the owner -> 403, unknown
// member -> 404. Removing an admin is owner-only (canRemoveAdmins);
// admins may otherwise remove regular members (canRemoveUsers).
//
// POST /api/organizations/:organizationId/members/:memberId/promote (admin)
// POST /api/organizations/:organizationId/members/:memberId/demote (owner)
// -> 200 updated membership row. Demoting yourself -> 400, demoting the
// owner -> 403, unknown member -> 404.
//
// POST /api/organizations/:organizationId/leave (member)
// Body: { confirm: "LEAVE" } — missing/wrong confirm -> 400
// -> 200 { organizationId, organizationName }; owner leaving -> 403.
//
// POST /api/organizations/:organizationId/transfer-ownership (owner)
// Body: { newOwnerId, confirm: "TRANSFER" } — missing/wrong confirm -> 400
// -> 200 { organizationId, organizationName, newOwnerName, newOwnerId }.
// Transferring to yourself -> 400, target not a member -> 400.
// Same size set as GET /api/me/avatar (user.route.ts).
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

export const organizationRoute = new Hono<OrgEnv>()
  .get("/", requireAuth, async (c) => {
    const user = c.get("user")!
    const orgs = await getOrganizations(user.id)
    return c.json(orgs, 200)
  })

  .post(
    "/",
    requireAuth,
    sValidator("json", createOrganizationSchema, validationHook),
    async (c) => {
      const user = c.get("user")!
      const { organizationName } = c.req.valid("json")
      const org = await createOrganization(user.id, organizationName)
      return c.json(org, 201)
    })

  .get("/:organizationId", ...orgUser, async (c) => {
    const membership = c.get("membership")!
    const org = membership.organization
    return c.json(
      {
        id: org.id,
        name: org.name,
        role: membership.role,
        permissions: getOrgPermissions(membership),
      },
      200
    )
  })

  // PATCH /api/organizations/:organizationId  —  update the organization name
  // Mirrors hireflow's tRPC organization.updateOrganization (owner-only).
  // 200 { id, name }
  // Validation failures -> 400 { message, errors: { organizationName: { message, type } } }
  // Unauthenticated -> 401 { message: "Unauthorized" }
  // Non-owner / non-member -> 403
  .patch(
    "/:organizationId",
    ...orgOwner,
    sValidator("json", updateOrganizationSchema, validationHook),
    async (c) => {
      const membership = c.get("membership")!
      const { organizationName } = c.req.valid("json")
      const org = await updateOrganization(membership.organization.id, organizationName)
      return c.json(org, 200)
    })

  // DELETE /api/organizations/:organizationId  —  delete the organization (owner only)
  // Body: { confirm: "DELETE" } — missing or any other value -> 400, deletion rejected
  // 200 { id, name }
  // Unauthenticated -> 401, not a member -> 403, not the owner -> 403
  .delete(
    "/:organizationId",
    ...orgOwner,
    sValidator("json", deleteOrganizationSchema, validationHook),
    async (c) => {
      const membership = c.get("membership")!
      const { confirm } = c.req.valid("json")
      if (confirm !== "DELETE") {
        throw new HTTPException(400, {
          message: 'Type "DELETE" to confirm deletion.',
        })
      }
      // Ownership re-checked under the org lock in the service: a delete
      // must not land after ownership was transferred away from the caller.
      const result = await deleteOrganization(
        membership.organization.id,
        membership.userId
      )
      if (result.state === "not_found") {
        throw new HTTPException(404, { message: "Organization not found" })
      }
      if (result.state === "forbidden") {
        throw new HTTPException(403, {
          message: "You are not the owner of this organization.",
        })
      }
      return c.json({ id: result.id, name: result.name }, 200)
    })

  .get(
    "/:organizationId/members",
    ...orgUser,
    sValidator("query", getOrganizationMembersQuerySchema, validationHook),
    async (c) => {
      const membership = c.get("membership")!
      const { q } = c.req.valid("query")
      const members = await searchOrganizationMembers(
        membership.organization.id,
        q
      )
      return c.json(members, 200)
    }
  )

  // Member-only, like the list: the service joins through the membership
  // row, so a non-member target 404s exactly like a member with no avatar.
  .get(
    "/:organizationId/members/:memberId/avatar",
    ...orgUser,
    async (c) => {
      const membership = c.get("membership")!
      const memberId = c.req.param("memberId")!
      const size = parseAvatarSize(c.req.query("size"))
      const avatarUrl = await getOrganizationMemberAvatarUrl(
        membership.organization.id,
        memberId,
        size
      )
      if (!avatarUrl) {
        throw new HTTPException(404, { message: "No avatar" })
      }
      c.header("Cache-Control", "private, max-age=3600")
      return c.redirect(avatarUrl, 302)
    }
  )

  .delete("/:organizationId/members/:memberId", ...orgAdmin, async (c) => {
    const membership = c.get("membership")!
    const memberId = c.req.param("memberId")!
    if (memberId === membership.userId) {
      throw new HTTPException(403, {
        message:
          "You cannot remove yourself from this organization. Please leave the organization instead.",
      })
    }
    // Mirrors canRemoveAdmins (owner-only): an admin may remove regular
    // members, but removing another admin is reserved for the owner. The
    // guarded service call locks the org row, re-checks the caller's admin
    // status, who the owner is, and the target's role right now, and only
    // then deletes — so neither a concurrent promote, demote, nor transfer
    // can slip past it.
    const result = await removeOrganizationMemberTx(
      membership.organization.id,
      memberId,
      membership.userId
    )
    if (result.state === "not_found") {
      throw new HTTPException(404, { message: "Member not found" })
    }
    if (result.state === "forbidden") {
      throw new HTTPException(403, {
        message:
          result.reason === "caller_not_admin"
            ? "You are not an admin of this organization."
            : result.reason === "target_is_owner"
              ? "You cannot remove the organization owner"
              : "Only the organization owner can remove an admin",
      })
    }
    return c.json(
      {
        organizationId: result.organizationId,
        organizationName: result.organizationName,
      },
      200
    )
  })

  .post(
    "/:organizationId/members/:memberId/promote",
    ...orgAdmin,
    async (c) => {
      const membership = c.get("membership")!
      const memberId = c.req.param("memberId")!
      // Admin status is re-checked under the org lock in the service, so
      // a promote racing a demote/remove of the caller cannot land after
      // the caller lost admin rights.
      const result = await promoteOrganizationMemberTx(
        membership.organization.id,
        membership.userId,
        memberId
      )
      if (result.state === "not_found") {
        throw new HTTPException(404, { message: "Member not found" })
      }
      if (result.state === "forbidden") {
        throw new HTTPException(403, {
          message: "You are not an admin of this organization.",
        })
      }
      return c.json(result.member, 200)
    }
  )

  .post(
    "/:organizationId/members/:memberId/demote",
    ...orgOwner,
    async (c) => {
      const membership = c.get("membership")!
      const memberId = c.req.param("memberId")!
      if (memberId === membership.userId) {
        throw new HTTPException(400, {
          message: "You cannot demote yourself",
        })
      }
      // Ownership is re-checked under the org lock in the service, so a
      // demote racing a transfer cannot land on the new owner.
      const result = await demoteOrganizationMemberTx(
        membership.organization.id,
        membership.userId,
        memberId
      )
      if (result.state === "not_found") {
        throw new HTTPException(404, { message: "Member not found" })
      }
      if (result.state === "forbidden") {
        throw new HTTPException(403, {
          message:
            result.reason === "target_is_owner"
              ? "You cannot demote the organization owner"
              : "Only the organization owner can demote members",
        })
      }
      return c.json(result.member, 200)
    }
  )

  .post(
    "/:organizationId/leave",
    ...orgUser,
    sValidator("json", leaveOrganizationSchema, validationHook),
    async (c) => {
      const membership = c.get("membership")!
      const { confirm } = c.req.valid("json")
      if (confirm !== "LEAVE") {
        throw new HTTPException(400, {
          message: 'Type "LEAVE" to confirm leaving the organization.',
        })
      }
      if (membership.userId === membership.organization.ownerId) {
        throw new HTTPException(403, {
          message: "You cannot leave the organization as the owner",
        })
      }
      // Locked re-check inside the service: a leave that started before a
      // transfer to this user must not delete the new owner's membership.
      const result = await leaveOrganizationMemberTx(
        membership.organization.id,
        membership.userId
      )
      if (result.state === "not_found") {
        throw new HTTPException(404, { message: "Member not found" })
      }
      if (result.state === "forbidden") {
        throw new HTTPException(403, {
          message: "You cannot leave the organization as the owner",
        })
      }
      return c.json(
        {
          organizationId: result.organizationId,
          organizationName: result.organizationName,
        },
        200
      )
    }
  )

  .post(
    "/:organizationId/transfer-ownership",
    ...orgOwner,
    sValidator("json", transferOwnershipSchema, validationHook),
    async (c) => {
      const membership = c.get("membership")!
      const { newOwnerId, confirm } = c.req.valid("json")
      if (confirm !== "TRANSFER") {
        throw new HTTPException(400, {
          message: 'Type "TRANSFER" to confirm ownership transfer.',
        })
      }
      if (newOwnerId === membership.userId) {
        throw new HTTPException(400, {
          message: "You are already the owner",
        })
      }
      // Membership and caller ownership are re-verified under lock inside
      // the service — a target who leaves after this handler starts must
      // abort the transfer instead of receiving ownership.
      const result = await transferOrganizationOwnership(
        membership.organization.id,
        membership.userId,
        newOwnerId
      )
      if (result.state === "not_found") {
        throw new HTTPException(
          result.reason === "organization_not_found" ? 404 : 400,
          {
            message:
              result.reason === "organization_not_found"
                ? "Organization not found"
                : "Selected member is not part of this organization",
          }
        )
      }
      if (result.state === "forbidden") {
        throw new HTTPException(403, {
          message: "You are not the owner of this organization.",
        })
      }
      return c.json(
        {
          organizationId: result.organizationId,
          organizationName: result.organizationName,
          newOwnerName: result.newOwnerName,
          newOwnerId: result.newOwnerId,
        },
        200
      )
    }
  )

