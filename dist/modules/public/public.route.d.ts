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
                    phone: string;
                    resume?: string | null | undefined;
                    notes?: string | null | undefined;
                };
            };
        } | {
            output: {
                outcome: "pending_refreshed" | "restarted";
                status: "pending";
                jobTitle: string;
                organizationName: string;
                snapshotChanged: boolean;
                emailSent?: boolean | undefined;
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
                    resume?: string | null | undefined;
                    notes?: string | null | undefined;
                };
            };
        } | {
            output: {
                outcome: "created";
                status: "confirmed" | "pending";
                jobTitle: string;
                organizationName: string;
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
                    resume?: string | null | undefined;
                    notes?: string | null | undefined;
                };
            };
        } | {
            output: {
                outcome: "already_confirmed";
                status: "confirmed";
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
                    name: string;
                    email: string;
                    phone: string;
                    resume?: string | null | undefined;
                    notes?: string | null | undefined;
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
    "/applications/view": {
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
                application: {
                    id: string;
                    status: (["applied", "screening", "interview", "offer", "hired", "rejected"])[number];
                    name: string;
                    phone: string;
                    resume: string | null;
                    notes: string | null;
                    jobTitle: string;
                    organizationName: string;
                };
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
    "/applications/mine/:applicationId": {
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
                    resume?: string | null | undefined;
                    notes?: string | null | undefined;
                };
            };
        } | {
            output: {
                application: {
                    id: string;
                    status: (["applied", "screening", "interview", "offer", "hired", "rejected"])[number];
                    name: string;
                    phone: string;
                    resume: string | null;
                    notes: string | null;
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
                    resume?: string | null | undefined;
                    notes?: string | null | undefined;
                };
            };
        };
    };
}, "/", "/applications/mine/:applicationId">;
