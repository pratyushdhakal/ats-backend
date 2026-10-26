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
    "/jobs/:slug": {
        $get: {
            output: {
                id: string;
                title: string;
                description: string | null;
                location: string | null;
                workType: string;
                organizationName: string;
            };
            outputFormat: "json";
            status: 200;
            input: {
                param: {
                    slug: string;
                };
            };
        } | {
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
                    slug: string;
                };
            };
        };
    };
} & {
    "/jobs/:slug/apply": {
        $post: {
            output: {
                status: "confirmed" | "pending";
                jobTitle: string;
                organizationName: string;
            };
            outputFormat: "json";
            status: 201;
            input: {
                param: {
                    slug: string;
                };
            } & {
                json: {
                    name: string;
                    email: string;
                    phone?: string | null | undefined;
                    resume?: string | null | undefined;
                    notes?: string | null | undefined;
                };
            };
        } | {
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
                    slug: string;
                };
            } & {
                json: {
                    name: string;
                    email: string;
                    phone?: string | null | undefined;
                    resume?: string | null | undefined;
                    notes?: string | null | undefined;
                };
            };
        } | {
            output: {
                message: string;
            };
            outputFormat: "json";
            status: 409;
            input: {
                param: {
                    slug: string;
                };
            } & {
                json: {
                    name: string;
                    email: string;
                    phone?: string | null | undefined;
                    resume?: string | null | undefined;
                    notes?: string | null | undefined;
                };
            };
        };
    };
} & {
    "/applications/confirm": {
        $post: {
            output: {
                jobTitle: string;
                organizationName: string;
                applicantName: string;
            };
            outputFormat: "json";
            status: 200;
            input: {
                json: {
                    token: string;
                };
            };
        } | {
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
                    token: string;
                };
            };
        };
    };
}, "/api/public"> | import("hono/types").MergeSchemaPath<{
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
        } | {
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
                    canCreateJob: boolean;
                    canEditJob: boolean;
                    canDeleteJob: boolean;
                    canCreateApplication: boolean;
                    canShareJob: boolean;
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
    "/": {
        $get: {
            output: {
                id: string;
                status: "applied" | "hired" | "interview" | "offer" | "rejected" | "screening";
                createdAt: string;
                job: {
                    id: string;
                    title: string;
                };
                candidate: {
                    id: string;
                    name: string;
                    email: string;
                };
            }[];
            outputFormat: "json";
            status: 200;
            input: {
                query: {
                    status?: "applied" | "hired" | "interview" | "offer" | "rejected" | "screening" | undefined;
                    jobId?: string | undefined;
                    candidateId?: string | undefined;
                };
            };
        } | {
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
                query: {
                    status?: "applied" | "hired" | "interview" | "offer" | "rejected" | "screening" | undefined;
                    jobId?: string | undefined;
                    candidateId?: string | undefined;
                };
            };
        };
    };
} & {
    "/": {
        $post: {
            output: {
                id: string;
                status: "applied" | "hired" | "interview" | "offer" | "rejected" | "screening";
                createdAt: string;
                job: {
                    id: string;
                    title: string;
                };
                candidate: {
                    id: string;
                    name: string;
                    email: string;
                };
            };
            outputFormat: "json";
            status: 201;
            input: {
                json: {
                    jobId: string;
                    candidateId: string;
                    status?: "applied" | "hired" | "interview" | "offer" | "rejected" | "screening" | undefined;
                    notes?: string | null | undefined;
                    resume?: string | null | undefined;
                };
            };
        } | {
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
                    jobId: string;
                    candidateId: string;
                    status?: "applied" | "hired" | "interview" | "offer" | "rejected" | "screening" | undefined;
                    notes?: string | null | undefined;
                    resume?: string | null | undefined;
                };
            };
        } | {
            output: {
                message: string;
            };
            outputFormat: "json";
            status: 409;
            input: {
                json: {
                    jobId: string;
                    candidateId: string;
                    status?: "applied" | "hired" | "interview" | "offer" | "rejected" | "screening" | undefined;
                    notes?: string | null | undefined;
                    resume?: string | null | undefined;
                };
            };
        };
    };
} & {
    "/:applicationId": {
        $delete: {
            output: {
                id: string;
                status: "applied" | "hired" | "interview" | "offer" | "rejected" | "screening";
                createdAt: string;
                job: {
                    id: string;
                    title: string;
                };
                candidate: {
                    id: string;
                    name: string;
                    email: string;
                };
            };
            outputFormat: "json";
            status: 200;
            input: {
                param: {
                    applicationId: string;
                };
            };
        } | {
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
                    applicationId: string;
                };
            };
        };
    };
}, "/api/organizations/:organizationId/applications"> | import("hono/types").MergeSchemaPath<{
    "/": {
        $get: {
            output: {
                id: string;
                organizationId: string;
                name: string;
                email: string;
                phone: string;
                source: "admin" | "application" | "import";
                hasConfirmedApplication: boolean;
                createdAt: string;
                updatedAt: string;
            }[];
            outputFormat: "json";
            status: 200;
            input: {
                query: {
                    excludeJobId?: string | undefined;
                    sort?: "createdAt" | "email" | "name" | "phone" | undefined;
                    order?: "asc" | "desc" | undefined;
                    q?: string | undefined;
                };
            };
        } | {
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
                query: {
                    excludeJobId?: string | undefined;
                    sort?: "createdAt" | "email" | "name" | "phone" | undefined;
                    order?: "asc" | "desc" | undefined;
                    q?: string | undefined;
                };
            };
        };
    };
} & {
    "/": {
        $post: {
            output: {
                createdAt: string;
                email: string;
                hasConfirmedApplication: boolean;
                id: string;
                name: string;
                organizationId: string;
                phone: string;
                source: "admin" | "application" | "import";
                updatedAt: string;
            };
            outputFormat: "json";
            status: 201;
            input: {
                json: {
                    name: string;
                    email: string;
                    phone: string;
                };
            };
        } | {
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
                    phone: string;
                };
            };
        } | {
            output: {
                message: string;
                errors: {
                    email: {
                        message: string;
                        type: string;
                    };
                };
            };
            outputFormat: "json";
            status: 409;
            input: {
                json: {
                    name: string;
                    email: string;
                    phone: string;
                };
            };
        };
    };
} & {
    "/:candidateId": {
        $put: {
            output: {
                id: string;
                organizationId: string;
                name: string;
                email: string;
                phone: string;
                source: "admin" | "application" | "import";
                hasConfirmedApplication: boolean;
                createdAt: string;
                updatedAt: string;
            };
            outputFormat: "json";
            status: 200;
            input: {
                param: {
                    candidateId: string;
                };
            } & {
                json: {
                    name: string;
                    phone: string;
                };
            };
        } | {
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
                    candidateId: string;
                };
            } & {
                json: {
                    name: string;
                    phone: string;
                };
            };
        };
    };
} & {
    "/:candidateId": {
        $delete: {
            output: {
                createdAt: string;
                email: string;
                hasConfirmedApplication: boolean;
                id: string;
                name: string;
                organizationId: string;
                phone: string;
                source: "admin" | "application" | "import";
                updatedAt: string;
            };
            outputFormat: "json";
            status: 200;
            input: {
                param: {
                    candidateId: string;
                };
            };
        } | {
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
                    candidateId: string;
                };
            };
        };
    };
}, "/api/organizations/:organizationId/candidates"> | import("hono/types").MergeSchemaPath<{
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
                publicSlug: string | null;
                isPublic: boolean;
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
            input: {
                query: {
                    status?: "active" | "closed" | "draft" | undefined;
                    workType?: "hybrid" | "onsite" | "remote" | undefined;
                    q?: string | undefined;
                    excludeCandidateId?: string | undefined;
                };
            };
        } | {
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
                query: {
                    status?: "active" | "closed" | "draft" | undefined;
                    workType?: "hybrid" | "onsite" | "remote" | undefined;
                    q?: string | undefined;
                    excludeCandidateId?: string | undefined;
                };
            };
        };
    };
} & {
    "/:jobId": {
        $get: {
            output: {
                applications: {
                    id: string;
                    status: "applied" | "hired" | "interview" | "offer" | "rejected" | "screening";
                    createdAt: string;
                    job: {
                        id: string;
                        title: string;
                    };
                    candidate: {
                        id: string;
                        name: string;
                        email: string;
                    };
                }[];
                createdAt: string;
                description: string;
                id: string;
                isPublic: boolean;
                location: string | null;
                maxCapacity: number | null;
                organizationId: string;
                publicSlug: string | null;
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
        } | {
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
        };
    };
} & {
    "/": {
        $post: {
            output: {
                createdAt: string;
                description: string;
                id: string;
                isPublic: boolean;
                location: string | null;
                maxCapacity: number | null;
                organizationId: string;
                publicSlug: string | null;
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
        } | {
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
        };
    };
} & {
    "/:jobId": {
        $put: {
            output: {
                id: string;
                organizationId: string;
                title: string;
                description: string;
                status: "active" | "closed" | "draft";
                workType: "hybrid" | "onsite" | "remote";
                location: string | null;
                maxCapacity: number | null;
                publicSlug: string | null;
                isPublic: boolean;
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
        } | {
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
        };
    };
} & {
    "/:jobId": {
        $delete: {
            output: {
                createdAt: string;
                description: string;
                id: string;
                isPublic: boolean;
                location: string | null;
                maxCapacity: number | null;
                organizationId: string;
                publicSlug: string | null;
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
        } | {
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
