import { auth } from "./auth.js";
export type AuthEnv = {
    Variables: {
        session: typeof auth.$Infer.Session | null;
        user: typeof auth.$Infer.Session["user"] | null;
    };
};
export declare const sessionMiddleware: import("hono").MiddlewareHandler<AuthEnv, string, {}, Response>;
export declare const requireAuth: import("hono").MiddlewareHandler<AuthEnv, string, {}, Response>;
