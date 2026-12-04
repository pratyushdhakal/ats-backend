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
    "/signature": {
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
                    target: "avatar" | "resume";
                    contentType: string;
                    size: number;
                };
            };
        } | {
            output: {
                cloudName: string;
                apiKey: string;
                timestamp: number;
                signature: string;
                publicId: string;
                resourceType: "image" | "raw";
                deliveryType: "authenticated" | "upload";
                uploadUrl: string;
                extension: string;
            };
            outputFormat: "json";
            status: 201;
            input: {
                json: {
                    target: "avatar" | "resume";
                    contentType: string;
                    size: number;
                };
            };
        };
    };
}, "/api/organizations/:organizationId/uploads"> | import("hono/types").MergeSchemaPath<{
    "/": {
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
                query: {
                    excludeJobId?: string | undefined;
                    sort?: "createdAt" | "email" | "name" | "phone" | undefined;
                    order?: "asc" | "desc" | undefined;
                    q?: string | undefined;
                };
            };
        } | {
            output: {
                createdAt: string;
                email: string;
                hasConfirmedApplication: boolean;
                id: string;
                name: string;
                phone: string;
                source: "admin" | "application" | "import";
            }[] | {
                linkedConfirmationStatus: ("confirmed" | "declined" | "expired" | "pending") | null;
                email: string;
                id: string;
                name: string;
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
                    name: string;
                    email: string;
                    phone: string;
                };
            };
        } | {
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
        } | {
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
        };
    };
} & {
    "/:candidateId": {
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
                    candidateId: string;
                };
            };
        } | {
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
        };
    };
}, "/api/organizations/:organizationId/candidates"> | import("hono/types").MergeSchemaPath<{
    "/": {
        $get: {
            output: {
                id: string;
                status: "applied" | "hired" | "interview" | "offer" | "rejected" | "screening";
                source: "admin" | "application" | "import";
                resumeKey: string | null;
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
                    confirmation?: "confirmed" | "declined" | "expired" | "pending" | undefined;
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
                    confirmation?: "confirmed" | "declined" | "expired" | "pending" | undefined;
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
                    jobId: string;
                    candidateId: string;
                    status?: "applied" | "hired" | "interview" | "offer" | "rejected" | "screening" | undefined;
                    notes?: string | null | undefined;
                    resumeKey?: string | null | undefined;
                    resumeFileName?: string | null | undefined;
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
                    resumeKey?: string | null | undefined;
                    resumeFileName?: string | null | undefined;
                };
            };
        } | {
            output: {
                id: string;
                status: "applied" | "hired" | "interview" | "offer" | "rejected" | "screening";
                source: "admin" | "application" | "import";
                resumeKey: string | null;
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
                promotedFrom: "declined" | "expired" | "pending";
            } | {
                id: string;
                status: "applied" | "hired" | "interview" | "offer" | "rejected" | "screening";
                source: "admin" | "application" | "import";
                resumeKey: string | null;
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
                promotedFrom: null;
            };
            outputFormat: "json";
            status: 201;
            input: {
                json: {
                    jobId: string;
                    candidateId: string;
                    status?: "applied" | "hired" | "interview" | "offer" | "rejected" | "screening" | undefined;
                    notes?: string | null | undefined;
                    resumeKey?: string | null | undefined;
                    resumeFileName?: string | null | undefined;
                };
            };
        };
    };
} & {
    "/:applicationId": {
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
                    applicationId: string;
                };
            };
        } | {
            output: {
                id: string;
                status: "applied" | "hired" | "interview" | "offer" | "rejected" | "screening";
                source: "admin" | "application" | "import";
                resumeKey: string | null;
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
        };
    };
} & {
    "/:applicationId/resume": {
        $get: {
            output: {};
            outputFormat: string;
            status: import("hono/utils/http-status").StatusCode;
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
} & {
    "/:organizationId": {
        $patch: {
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
            } & {
                param: {
                    organizationId: string;
                };
            };
        } | {
            output: {
                id: string;
                name: string;
            };
            outputFormat: "json";
            status: 200;
            input: {
                json: {
                    organizationName: string;
                };
            } & {
                param: {
                    organizationId: string;
                };
            };
        };
    };
} & {
    "/:organizationId": {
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
                json: {
                    confirm: string;
                };
            } & {
                param: {
                    organizationId: string;
                };
            };
        } | {
            output: {
                id: string;
                name: string;
            };
            outputFormat: "json";
            status: 200;
            input: {
                json: {
                    confirm: string;
                };
            } & {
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
        } | {
            output: {
                linkedConfirmationStatus: ("confirmed" | "declined" | "expired" | "pending") | null;
                id: string;
                status: "active" | "closed" | "draft";
                title: string;
            }[] | {
                stats: {
                    totalApplications: number;
                    toReview: number;
                    interviewing: number;
                    hired: number;
                };
                createdAt: string;
                description: string;
                id: string;
                isPublic: boolean;
                location: string | null;
                maxCapacity: number | null;
                publicSlug: string;
                status: "active" | "closed" | "draft";
                title: string;
                workType: "hybrid" | "onsite" | "remote";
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
                    id: string;
                    status: "applied" | "hired" | "interview" | "offer" | "rejected" | "screening";
                    source: "admin" | "application" | "import";
                    resumeKey: string | null;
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
                publicSlug: string;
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
                isPublic: boolean;
                location: string | null;
                maxCapacity: number | null;
                organizationId: string;
                publicSlug: string;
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
                publicSlug: string;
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
                isPublic: boolean;
                location: string | null;
                maxCapacity: number | null;
                organizationId: string;
                publicSlug: string;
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
}, "/api/organizations/:organizationId/jobs"> | import("hono/types").MergeSchemaPath<{
    "/jobs/:slug": {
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
                    slug: string;
                };
            };
        } | {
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
        };
    };
} & {
    "/jobs/:slug/uploads/signature": {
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
                param: {
                    slug: string;
                };
            } & {
                json: {
                    contentType: string;
                    size: number;
                };
            };
        } | {
            output: {
                cloudName: string;
                apiKey: string;
                timestamp: number;
                signature: string;
                publicId: string;
                resourceType: "image" | "raw";
                deliveryType: "authenticated" | "upload";
                uploadUrl: string;
                extension: string;
            };
            outputFormat: "json";
            status: 201;
            input: {
                param: {
                    slug: string;
                };
            } & {
                json: {
                    contentType: string;
                    size: number;
                };
            };
        };
    };
} & {
    "/jobs/:slug/apply": {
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
                param: {
                    slug: string;
                };
            } & {
                json: {
                    name: string;
                    email: string;
                    phone: string;
                    notes?: string | null | undefined;
                    resumeKey?: string | null | undefined;
                    resumeFileName?: string | null | undefined;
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
                    phone: string;
                    notes?: string | null | undefined;
                    resumeKey?: string | null | undefined;
                    resumeFileName?: string | null | undefined;
                };
            };
        } | {
            output: {
                outcome: "pending_refreshed" | "restarted";
                status: "pending";
                jobTitle: string;
                organizationName: string;
                snapshotChanged: boolean;
                applicationId: string | undefined;
                canManage: boolean;
                emailSent?: boolean | undefined;
                resendLimitReached?: true | undefined;
                resendRetryAfterSeconds?: number | undefined;
                resendCooldownSeconds?: number | undefined;
            };
            outputFormat: "json";
            status: 200;
            input: {
                param: {
                    slug: string;
                };
            } & {
                json: {
                    name: string;
                    email: string;
                    phone: string;
                    notes?: string | null | undefined;
                    resumeKey?: string | null | undefined;
                    resumeFileName?: string | null | undefined;
                };
            };
        } | {
            output: {
                outcome: "created";
                status: "confirmed" | "pending";
                jobTitle: string;
                organizationName: string;
                applicationId: string | undefined;
                canManage: boolean;
                emailSent?: boolean | undefined;
                resendCooldownSeconds?: number | undefined;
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
                    phone: string;
                    notes?: string | null | undefined;
                    resumeKey?: string | null | undefined;
                    resumeFileName?: string | null | undefined;
                };
            };
        } | {
            output: {
                outcome: "already_confirmed" | "confirmed_instantly";
                status: "confirmed";
                jobTitle: string;
                organizationName: string;
                applicationId: string;
                canManage: boolean;
            };
            outputFormat: "json";
            status: 200;
            input: {
                param: {
                    slug: string;
                };
            } & {
                json: {
                    name: string;
                    email: string;
                    phone: string;
                    notes?: string | null | undefined;
                    resumeKey?: string | null | undefined;
                    resumeFileName?: string | null | undefined;
                };
            };
        };
    };
} & {
    "/jobs/:slug/apply/resend": {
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
                param: {
                    slug: string;
                };
            } & {
                json: {
                    email: string;
                };
            };
        } | {
            output: {
                outcome: string;
                status: string;
                jobTitle: string;
                organizationName: string;
            };
            outputFormat: "json";
            status: 200;
            input: {
                param: {
                    slug: string;
                };
            } & {
                json: {
                    email: string;
                };
            };
        } | {
            output: {
                outcome: "declined";
                status: "declined";
                jobTitle: string;
                organizationName: string;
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
                    email: string;
                };
            };
        };
    };
} & {
    "/jobs/:slug/apply/status": {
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
                param: {
                    slug: string;
                };
            } & {
                json: {
                    email: string;
                };
            };
        } | {
            output: {
                outcome: "pending";
                status: "pending";
                jobTitle: string;
                organizationName: string;
                emailSent: boolean;
                resendCooldownSeconds?: number;
                resendLimitReached?: boolean;
                resendRetryAfterSeconds?: number;
            } | {
                outcome: "already_confirmed";
                status: "confirmed";
                jobTitle: string;
                organizationName: string;
            } | {
                outcome: "declined";
                status: "declined";
                jobTitle: string;
                organizationName: string;
            } | {
                outcome: "noop";
                status: "pending";
                jobTitle: string;
                organizationName: string;
            };
            outputFormat: "json";
            status: 200;
            input: {
                param: {
                    slug: string;
                };
            } & {
                json: {
                    email: string;
                };
            };
        };
    };
} & {
    "/applications/confirm": {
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
                    token: string;
                };
            };
        } | {
            output: {
                jobTitle: string;
                organizationName: string;
                applicantName: string;
                applicationId: string;
            };
            outputFormat: "json";
            status: 200;
            input: {
                json: {
                    token: string;
                };
            };
        };
    };
} & {
    "/applications/:applicationId/confirm": {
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
                param: {
                    applicationId: string;
                };
            };
        } | {
            output: {
                outcome: "expired";
                status: "expired";
                message: string;
                jobPublicSlug: string | null;
                organizationName: string | null;
                jobTitle: string | null;
            };
            outputFormat: "json";
            status: 410;
            input: {
                param: {
                    applicationId: string;
                };
            };
        } | {
            output: {
                application: {
                    id: string;
                    status: (["applied", "screening", "interview", "offer", "hired", "rejected"])[number];
                    confirmationStatus: (["pending", "confirmed", "declined", "expired"])[number];
                    appliedAt: string;
                    name: string;
                    phone: string;
                    notes: string | null;
                    hasResume: boolean;
                    resumeFileName: string | null;
                    jobTitle: string;
                    organizationName: string;
                    jobPublicSlug: string | null;
                };
            };
            outputFormat: "json";
            status: 200;
            input: {
                param: {
                    applicationId: string;
                };
            };
        };
    };
} & {
    "/applications/:applicationId/decline": {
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
                param: {
                    applicationId: string;
                };
            };
        } | {
            output: {
                outcome: "expired";
                status: "expired";
                message: string;
                jobPublicSlug: string | null;
                organizationName: string | null;
                jobTitle: string | null;
            };
            outputFormat: "json";
            status: 410;
            input: {
                param: {
                    applicationId: string;
                };
            };
        } | {
            output: {
                cancelled: true;
            };
            outputFormat: "json";
            status: 200;
            input: {
                param: {
                    applicationId: string;
                };
            };
        };
    };
} & {
    "/applications/decline": {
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
                    token: string;
                };
            };
        } | {
            output: {
                outcome: "expired";
                status: "expired";
                message: string;
                jobPublicSlug: string | null;
                organizationName: string | null;
                jobTitle: string | null;
            };
            outputFormat: "json";
            status: 410;
            input: {
                json: {
                    token: string;
                };
            };
        } | {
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
        };
    };
} & {
    "/candidate-sessions": {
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
                    token: string;
                };
            };
        } | {
            output: {
                outcome: "expired";
                status: "expired";
                message: string;
                jobPublicSlug: string | null;
                organizationName: string | null;
                jobTitle: string | null;
            };
            outputFormat: "json";
            status: 410;
            input: {
                json: {
                    token: string;
                };
            };
        } | {
            output: {
                applicationId: string;
            };
            outputFormat: "json";
            status: 201;
            input: {
                json: {
                    token: string;
                };
            };
        };
    };
} & {
    "/applications/:applicationId": {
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
                    applicationId: string;
                };
            };
        } | {
            output: {
                outcome: "expired";
                status: "expired";
                message: string;
                jobPublicSlug: string | null;
                organizationName: string | null;
                jobTitle: string | null;
            };
            outputFormat: "json";
            status: 410;
            input: {
                param: {
                    applicationId: string;
                };
            };
        } | {
            output: {
                application: {
                    id: string;
                    status: (["applied", "screening", "interview", "offer", "hired", "rejected"])[number];
                    confirmationStatus: (["pending", "confirmed", "declined", "expired"])[number];
                    appliedAt: string;
                    name: string;
                    phone: string;
                    notes: string | null;
                    hasResume: boolean;
                    resumeFileName: string | null;
                    jobTitle: string;
                    organizationName: string;
                    jobPublicSlug: string | null;
                };
            };
            outputFormat: "json";
            status: 200;
            input: {
                param: {
                    applicationId: string;
                };
            };
        };
    };
} & {
    "/applications/:applicationId": {
        $patch: {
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
            } & {
                json: {
                    name?: string | undefined;
                    phone?: string | undefined;
                    notes?: string | null | undefined;
                    resumeKey?: string | null | undefined;
                    resumeFileName?: string | null | undefined;
                };
            };
        } | {
            output: {
                outcome: "expired";
                status: "expired";
                message: string;
                jobPublicSlug: string | null;
                organizationName: string | null;
                jobTitle: string | null;
            };
            outputFormat: "json";
            status: 410;
            input: {
                param: {
                    applicationId: string;
                };
            } & {
                json: {
                    name?: string | undefined;
                    phone?: string | undefined;
                    notes?: string | null | undefined;
                    resumeKey?: string | null | undefined;
                    resumeFileName?: string | null | undefined;
                };
            };
        } | {
            output: {
                application: {
                    id: string;
                    status: (["applied", "screening", "interview", "offer", "hired", "rejected"])[number];
                    confirmationStatus: (["pending", "confirmed", "declined", "expired"])[number];
                    appliedAt: string;
                    name: string;
                    phone: string;
                    notes: string | null;
                    hasResume: boolean;
                    resumeFileName: string | null;
                };
            };
            outputFormat: "json";
            status: 200;
            input: {
                param: {
                    applicationId: string;
                };
            } & {
                json: {
                    name?: string | undefined;
                    phone?: string | undefined;
                    notes?: string | null | undefined;
                    resumeKey?: string | null | undefined;
                    resumeFileName?: string | null | undefined;
                };
            };
        };
    };
} & {
    "/applications/:applicationId/uploads/signature": {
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
                param: {
                    applicationId: string;
                };
            } & {
                json: {
                    contentType: string;
                    size: number;
                };
            };
        } | {
            output: {
                cloudName: string;
                apiKey: string;
                timestamp: number;
                signature: string;
                publicId: string;
                resourceType: "image" | "raw";
                deliveryType: "authenticated" | "upload";
                uploadUrl: string;
                extension: string;
            };
            outputFormat: "json";
            status: 201;
            input: {
                param: {
                    applicationId: string;
                };
            } & {
                json: {
                    contentType: string;
                    size: number;
                };
            };
        };
    };
} & {
    "/applications/:applicationId/resume": {
        $get: {
            output: {};
            outputFormat: string;
            status: import("hono/utils/http-status").StatusCode;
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
}, "/api/public">) & {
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
