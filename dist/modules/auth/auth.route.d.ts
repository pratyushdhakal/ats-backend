export declare const authRoute: import("hono/hono-base").HonoBase<{}, {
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
                    callbackURL?: string | undefined;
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
                    callbackURL?: string | undefined;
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
                    callbackURL?: string | undefined;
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
                    callbackURL?: string | undefined;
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
}, "/", "/*">;
