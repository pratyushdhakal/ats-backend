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
        } | {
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
}, "/", "/applications/confirm">;
