import { type OrgEnv } from "../organization/organization.middleware.js";
export declare const uploadRoute: import("hono/hono-base").HonoBase<OrgEnv, {
    "/signature": {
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
                    target: "avatar" | "resume";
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
                json: {
                    target: "avatar" | "resume";
                    contentType: string;
                    size: number;
                };
            };
        };
    };
}, "/", "/signature">;
