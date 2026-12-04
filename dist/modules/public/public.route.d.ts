export declare const publicRoute: import("hono/hono-base").HonoBase<import("hono/types").BlankEnv, {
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
}, "/", "/applications/:applicationId/resume">;
