import type { Context } from "hono";
import type { StandardSchemaV1 } from "@standard-schema/spec";
export type RHFFieldError = {
    message: string;
    type: string;
};
export type RHFErrors = Record<string, RHFFieldError>;
export declare function toRHFErrors(issues: readonly StandardSchemaV1.Issue[]): RHFErrors;
export declare function validationHook(result: {
    success: boolean;
    error?: readonly StandardSchemaV1.Issue[];
    data?: unknown;
    target?: string;
}, c: Context): (Response & import("hono").TypedResponse<{
    message: string;
    errors: {
        [x: string]: {
            message: string;
            type: string;
        };
    };
}, 400, "json">) | undefined;
