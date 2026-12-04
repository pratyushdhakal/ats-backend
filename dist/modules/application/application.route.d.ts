import { type OrgEnv } from "../organization/organization.middleware.js";
export declare const applicationRoute: import("hono/hono-base").HonoBase<OrgEnv, {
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
}, "/", "/:applicationId/resume">;
