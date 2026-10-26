import type { PublicApplyResult } from "./public.service.js";
export declare function notifyPublicApplication(outcome: PublicApplyResult, candidate: {
    name: string;
    email: string;
}): Promise<void>;
