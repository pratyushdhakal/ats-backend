import { type OrgEnv } from "../organization/organization.middleware.js";
export declare const jobRoute: import("hono/hono-base").HonoBase<OrgEnv, {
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
}, "/", "/:jobId">;
