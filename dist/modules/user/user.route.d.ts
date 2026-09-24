export declare const userRoute: import("hono/hono-base").HonoBase<import("hono/types").BlankEnv, {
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
}, "/", "/bootstrap">;
