import { type AuthEnv } from "./modules/auth/session.middleware.js";
export declare const app: import("hono/hono-base").HonoBase<AuthEnv, (({
    "/": {
        $get: {
            output: "Hello Hono!";
            outputFormat: "text";
            status: import("hono/utils/http-status").ContentfulStatusCode;
            input: {};
        };
    };
} | (import("hono/types").MergeSchemaPath<{
    "/login": {
        $post: {
            output: {
                message: string;
                errors: {
                    [x: string]: {
                        message: string;
                        type: string;
                    };
                };
            };
            outputFormat: "json";
            status: 400;
            input: {
                json: {
                    email: string;
                };
            };
        } | {
            output: {
                status: boolean;
            };
            outputFormat: "json";
            status: import("hono/utils/http-status").ContentfulStatusCode;
            input: {
                json: {
                    email: string;
                };
            };
        };
    };
} & {
    "/register": {
        $post: {
            output: {
                message: string;
                errors: {
                    [x: string]: {
                        message: string;
                        type: string;
                    };
                };
            };
            outputFormat: "json";
            status: 400;
            input: {
                json: {
                    name: string;
                    email: string;
                };
            };
        } | {
            output: {
                status: boolean;
            };
            outputFormat: "json";
            status: import("hono/utils/http-status").ContentfulStatusCode;
            input: {
                json: {
                    name: string;
                    email: string;
                };
            };
        };
    };
} & {
    "/sign-out": {
        $post: {
            output: {
                success: boolean;
                url: string | undefined;
                redirect: boolean | undefined;
            };
            outputFormat: "json";
            status: import("hono/utils/http-status").ContentfulStatusCode;
            input: {};
        };
    };
} & {
    "/session": {
        $get: {
            output: {
                session: {
                    id: string;
                    createdAt: string;
                    updatedAt: string;
                    userId: string;
                    expiresAt: string;
                    token: string;
                    ipAddress?: string | null | undefined;
                    userAgent?: string | null | undefined;
                };
                user: {
                    id: string;
                    createdAt: string;
                    updatedAt: string;
                    email: string;
                    emailVerified: boolean;
                    name: string;
                    image?: string | null | undefined;
                };
            } | null;
            outputFormat: "json";
            status: import("hono/utils/http-status").ContentfulStatusCode;
            input: {};
        };
    };
} & {
    "/*": {
        $get: {
            output: {};
            outputFormat: string;
            status: import("hono/utils/http-status").StatusCode;
            input: {};
        };
        $post: {
            output: {};
            outputFormat: string;
            status: import("hono/utils/http-status").StatusCode;
            input: {};
        };
    };
}, "/api/auth"> & {
    "/": {
        $get: {
            output: "Hello Hono!";
            outputFormat: "text";
            status: import("hono/utils/http-status").ContentfulStatusCode;
            input: {};
        };
    };
})) & {
    "/health": {
        $get: {
            output: {
                status: string;
                db: string;
            };
            outputFormat: "json";
            status: import("hono/utils/http-status").ContentfulStatusCode;
            input: {};
        };
    };
}) & {
    "/me": {
        $get: {
            output: {
                user: {
                    id: string;
                    createdAt: string;
                    updatedAt: string;
                    email: string;
                    emailVerified: boolean;
                    name: string;
                    image?: string | null | undefined;
                } | null;
            };
            outputFormat: "json";
            status: import("hono/utils/http-status").ContentfulStatusCode;
            input: {};
        };
    };
}, "/", "/me">;
export type AppType = typeof app;
