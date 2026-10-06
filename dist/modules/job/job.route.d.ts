import { type OrgEnv } from "../organization/organization.middleware.js";
export declare const jobRoute: import("hono/hono-base").HonoBase<OrgEnv, {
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
                    status?: "active" | "closed" | "draft" | undefined;
                    q?: string | undefined;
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
                    applicantEmail: string;
                    applicantName: string;
                    applicantPhone: string | null;
                    candidateId: string;
                    confirmationStatus: "confirmed" | "declined" | "expired" | "pending";
                    confirmedAt: string | null;
                    createdAt: string;
                    id: string;
                    jobId: string;
                    notes: string | null;
                    resume: string | null;
                    source: "admin" | "application" | "import";
                    status: "applied" | "hired" | "interview" | "offer" | "rejected" | "screening";
                    updatedAt: string;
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
        };
    };
}, "/", "/:jobId">;
