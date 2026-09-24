import { type AuthEnv } from "../auth/session.middleware.js";
import { getMembership } from "./organization.service.js";
export type Membership = NonNullable<Awaited<ReturnType<typeof getMembership>>>;
export type OrgEnv = AuthEnv & {
    Variables: {
        membership: Membership;
    };
};
export declare const requireMembership: import("hono").MiddlewareHandler<OrgEnv, string, {}, Response>;
export declare const requireAdmin: import("hono").MiddlewareHandler<OrgEnv, string, {}, Response>;
export declare const requireOwner: import("hono").MiddlewareHandler<OrgEnv, string, {}, Response>;
export declare const orgUser: readonly [import("hono").MiddlewareHandler<AuthEnv, string, {}, Response>, import("hono").MiddlewareHandler<OrgEnv, string, {}, Response>];
export declare const orgAdmin: readonly [import("hono").MiddlewareHandler<AuthEnv, string, {}, Response>, import("hono").MiddlewareHandler<OrgEnv, string, {}, Response>, import("hono").MiddlewareHandler<OrgEnv, string, {}, Response>];
export declare const orgOwner: readonly [import("hono").MiddlewareHandler<AuthEnv, string, {}, Response>, import("hono").MiddlewareHandler<OrgEnv, string, {}, Response>, import("hono").MiddlewareHandler<OrgEnv, string, {}, Response>, import("hono").MiddlewareHandler<OrgEnv, string, {}, Response>];
