import { type OrgEnv } from "../organization/organization.middleware.js";
export declare const applicationRoute: import("hono/hono-base").HonoBase<OrgEnv, {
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
                    notes?: string | undefined;
                    resume?: string | undefined;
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
                    notes?: string | undefined;
                    resume?: string | undefined;
                };
            };
        } | {
            output: {
                job: {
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
                candidate: {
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
            };
            outputFormat: "json";
            status: 201;
            input: {
                json: {
                    jobId: string;
                    candidateId: string;
                    status?: "applied" | "hired" | "interview" | "offer" | "rejected" | "screening" | undefined;
                    notes?: string | undefined;
                    resume?: string | undefined;
                };
            };
        };
    };
}, "/", "/">;
