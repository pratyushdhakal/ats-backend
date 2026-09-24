import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import z from "zod";
import { requireAuth } from "../auth/session.middleware.js";
import { getMembership } from "./organization.service.js";
// Mirrors hireflow tRPC:
// orgUserProcedure -> FORBIDDEN when not a member
// orgAdminProcedure -> FORBIDDEN when role !== "admin"
// orgCreatorProcedure -> FORBIDDEN when userId !== organization.ownerId
//
// Chain: requireAuth -> requireMembership -> requireAdmin / requireOwner.
// requireAdmin / requireOwner reuse context, no extra DB hit.
function resolveOrgId(c) {
    return (c.req.param("organizationId") ??
        undefined);
}
export const requireMembership = createMiddleware(async (c, next) => {
    const user = c.get("user");
    if (!user) {
        throw new HTTPException(401, { message: "Unauthorized" });
    }
    const orgId = resolveOrgId(c);
    if (!orgId) {
        throw new HTTPException(400, { message: "Organization id is required" });
    }
    if (!z.uuid().safeParse(orgId).success) {
        throw new HTTPException(404, { message: "Organization not found" });
    }
    const membership = await getMembership(user.id, orgId);
    if (!membership) {
        throw new HTTPException(403, {
            message: "You are not a member of this organization.",
        });
    }
    c.set("membership", membership);
    await next();
});
export const requireAdmin = createMiddleware(async (c, next) => {
    const membership = c.get("membership");
    if (!membership) {
        throw new HTTPException(403, {
            message: "You are not a member of this organization.",
        });
    }
    if (membership.role !== "admin") {
        throw new HTTPException(403, {
            message: "You are not an admin of this organization.",
        });
    }
    await next();
});
export const requireOwner = createMiddleware(async (c, next) => {
    const membership = c.get("membership");
    if (!membership) {
        throw new HTTPException(403, {
            message: "You are not a member of this organization.",
        });
    }
    if (membership.organization.ownerId !== membership.userId) {
        throw new HTTPException(403, {
            message: "You are not the owner of this organization.",
        });
    }
    await next();
});
export const orgUser = [requireAuth, requireMembership];
export const orgAdmin = [requireAuth, requireMembership, requireAdmin];
export const orgOwner = [requireAuth, requireMembership, requireAdmin, requireOwner];
