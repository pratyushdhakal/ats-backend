import { and, eq } from "drizzle-orm"
import { db } from "../../db/index.js"
import { organizationTable, organizationUserTable } from "../../db/schema.js"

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

// Mirrors hireflow's organization.getPermissions: flags derived per request
// from membership, so the frontend can gate UI (edit name, invites,
// member actions, danger zone) without duplicating role logic client-side.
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
  }
}

export type OrgPermissions = ReturnType<typeof getOrgPermissions>
