import type { PublicApplyResult } from "./public.service.js";
type ConfirmEmailCandidate = {
    name: string;
    email: string;
};
export declare function sendConfirmEmail(candidate: ConfirmEmailCandidate, ctx: {
    jobTitle: string;
    organizationName: string;
    rawToken: string;
    applicationId?: string;
}): Promise<boolean>;
export declare function sendApplicationReceipt(candidate: ConfirmEmailCandidate, ctx: {
    jobTitle: string;
    organizationName: string;
    applicationId?: string;
}): Promise<boolean>;
export declare function notifyPublicApplication(outcome: PublicApplyResult, candidate: ConfirmEmailCandidate): Promise<{
    emailSent: boolean;
}>;
export {};
