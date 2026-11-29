import { type OrgEnv } from "./organization.middleware.js";
export declare const organizationRoute: import("hono/hono-base").HonoBase<OrgEnv, {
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
}, "/", "/:organizationId">;
