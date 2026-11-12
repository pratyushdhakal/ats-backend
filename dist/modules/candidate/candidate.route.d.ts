import { type OrgEnv } from "../organization/organization.middleware.js";
export declare const candidateRoute: import("hono/hono-base").HonoBase<OrgEnv, {
    "/": {
        $get: {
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
}, "/", "/:candidateId">;
