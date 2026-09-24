import { type AuthEnv } from "./modules/auth/session.middleware.js";
export declare const app: import("hono/hono-base").HonoBase<AuthEnv, (import("hono/types").BlankSchema | import("hono/types").MergeSchemaPath<{
    "/bootstrap": {
        $get: {
            output: {
                user: null;
                defaultOrganizationId: null;
                organizationCount: number;
            };
            outputFormat: "json";
            status: 200;
            input: {};
        } | {
            output: {
                user: {
                    id: string;
                    name: string;
                    email: string;
                    image: string | null;
                };
                defaultOrganizationId: string | null;
                organizationCount: number;
            };
            outputFormat: "json";
            status: 200;
            input: {};
        };
    };
}, "/api/me"> | import("hono/types").MergeSchemaPath<{
    "/": {
        $get: {
            output: {
                createdAt: string;
                organization: {
                    createdAt: string;
                    id: string;
                    name: string;
                    ownerId: string;
                    updatedAt: string;
                };
                role: "admin" | "user";
                updatedAt: string;
            }[];
            outputFormat: "json";
            status: 200;
            input: {};
        };
    };
} & {
    "/": {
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
                    organizationName: string;
                };
            };
        } | {
            output: {
                id: string;
                name: string;
            };
            outputFormat: "json";
            status: 201;
            input: {
                json: {
                    organizationName: string;
                };
            };
        };
    };
} & {
    "/:organizationId": {
        $get: {
            output: {
                id: string;
                name: string;
                ownerId: string;
                role: "admin" | "user";
                permissions: {
                    canRemoveAdmins: boolean;
                    canRemoveUsers: boolean;
                    canPromoteUsers: boolean;
                    canDemoteAdmins: boolean;
                    canDeleteOrganization: boolean;
                    canTransferOwnership: boolean;
                    canLeave: boolean;
                    canEditName: boolean;
                    canInvite: boolean;
                };
                createdAt: string;
                updatedAt: string;
            };
            outputFormat: "json";
            status: 200;
            input: {
                param: {
                    organizationId: string;
                };
            };
        };
    };
}, "/api/organizations"> | import("hono/types").MergeSchemaPath<{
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
}, "/api/auth"> | import("hono/types").MergeSchemaPath<{
    "/": {
        $get: {
            output: {
                id: string;
                organizationId: string;
                title: string;
                description: string;
                status: "active" | "closed" | "draft";
                workType: "hybrid" | "onsite" | "remote";
                location: string | null;
                maxCapacity: number | null;
                createdAt: string;
                updatedAt: string;
                stats: {
                    totalApplications: number;
                    toReview: number;
                    interviewing: number;
                    hired: number;
                };
            }[];
            outputFormat: "json";
            status: 200;
            input: {};
        };
    };
} & {
    "/:jobId": {
        $get: {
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
                param: {
                    jobId: string;
                };
            };
        } | {
            output: {
                applications: {
                    candidateId: string;
                    createdAt: string;
                    jobId: string;
                    notes: string | null;
                    resume: string | null;
                    status: "applied" | "hired" | "interview" | "offer" | "rejected" | "screening";
                    updatedAt: string;
                }[];
                createdAt: string;
                description: string;
                id: string;
                location: string | null;
                maxCapacity: number | null;
                organizationId: string;
                status: "active" | "closed" | "draft";
                title: string;
                updatedAt: string;
                workType: "hybrid" | "onsite" | "remote";
            };
            outputFormat: "json";
            status: 200;
            input: {
                param: {
                    jobId: string;
                };
            };
        };
    };
} & {
    "/": {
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
                    title: string;
                    description: string;
                    status: "active" | "closed" | "draft";
                    workType: "hybrid" | "onsite" | "remote";
                    location?: string | null | undefined;
                    maxCapacity?: number | null | undefined;
                };
            };
        } | {
            output: {
                createdAt: string;
                description: string;
                id: string;
                location: string | null;
                maxCapacity: number | null;
                organizationId: string;
                status: "active" | "closed" | "draft";
                title: string;
                updatedAt: string;
                workType: "hybrid" | "onsite" | "remote";
            };
            outputFormat: "json";
            status: 201;
            input: {
                json: {
                    title: string;
                    description: string;
                    status: "active" | "closed" | "draft";
                    workType: "hybrid" | "onsite" | "remote";
                    location?: string | null | undefined;
                    maxCapacity?: number | null | undefined;
                };
            };
        };
    };
} & {
    "/:jobId": {
        $put: {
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
                param: {
                    jobId: string;
                };
            } & {
                json: {
                    title: string;
                    description: string;
                    status: "active" | "closed" | "draft";
                    workType: "hybrid" | "onsite" | "remote";
                    location?: string | null | undefined;
                    maxCapacity?: number | null | undefined;
                };
            };
        } | {
            output: {
                id: string;
                organizationId: string;
                title: string;
                description: string;
                status: "active" | "closed" | "draft";
                workType: "hybrid" | "onsite" | "remote";
                location: string | null;
                maxCapacity: number | null;
                createdAt: string;
                updatedAt: string;
            };
            outputFormat: "json";
            status: 200;
            input: {
                param: {
                    jobId: string;
                };
            } & {
                json: {
                    title: string;
                    description: string;
                    status: "active" | "closed" | "draft";
                    workType: "hybrid" | "onsite" | "remote";
                    location?: string | null | undefined;
                    maxCapacity?: number | null | undefined;
                };
            };
        };
    };
} & {
    "/:jobId": {
        $delete: {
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
                param: {
                    jobId: string;
                };
            };
        } | {
            output: {
                createdAt: string;
                description: string;
                id: string;
                location: string | null;
                maxCapacity: number | null;
                organizationId: string;
                status: "active" | "closed" | "draft";
                title: string;
                updatedAt: string;
                workType: "hybrid" | "onsite" | "remote";
            };
            outputFormat: "json";
            status: 200;
            input: {
                param: {
                    jobId: string;
                };
            };
        };
    };
}, "/api/organizations/:organizationId/jobs">) & {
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
}, "/", "/health">;
export type AppType = typeof app;
