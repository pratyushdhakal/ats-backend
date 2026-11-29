import { and, desc, eq } from "drizzle-orm";
import { db } from "../../db/index.js";
import { organizationTable, organizationUserTable } from "../../db/schema.js";
export async function createOrganization(userId, name) {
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
        });
        await tx.insert(organizationUserTable).values({
            organizationId: newOrg.id,
            userId,
            role: "admin",
        });
        return newOrg;
    });
    return createdOrg;
}
export async function getMembership(userId, organizationId) {
    return db.query.organizationUserTable.findFirst({
        where: and(eq(organizationUserTable.userId, userId), eq(organizationUserTable.organizationId, organizationId)),
        with: {
            organization: true,
        },
        columns: {
            organizationId: false
        }
    });
}
// Mirrors hireflow's getOrganizations: every org the user belongs to,
// most-recent-first, as memberships with the nested organization.
// Powers the org switcher (OrganizationsPopover) and leave/delete flows
// that pick the next org from this list.
export async function getOrganizations(userId) {
    return db.query.organizationUserTable.findMany({
        where: eq(organizationUserTable.userId, userId),
        orderBy: desc(organizationUserTable.createdAt),
        with: {
            organization: true,
        },
        columns: {
            organizationId: false,
            userId: false,
        },
    });
}
export async function updateOrganization(organizationId, name) {
    const [updatedOrganization] = await db
        .update(organizationTable)
        .set({ name })
        .where(eq(organizationTable.id, organizationId))
        .returning({
        id: organizationTable.id,
        name: organizationTable.name,
    });
    return updatedOrganization;
}
// Mirrors hireflow's organization.getPermissions: flags derived per request
// from membership, so the frontend can gate UI (edit name, invites,
// member actions, danger zone, jobs, applications) without duplicating
// role logic client-side.
export function getOrgPermissions(membership) {
    const isOwner = membership.userId === membership.organization.ownerId;
    const isAdmin = membership.role === "admin";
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
    };
}
export async function deleteOrganization(organizationId) {
    const [deletedOrganization] = await db
        .delete(organizationTable)
        .where(eq(organizationTable.id, organizationId))
        .returning({
        id: organizationTable.id,
        name: organizationTable.name,
    });
    return deletedOrganization;
}
