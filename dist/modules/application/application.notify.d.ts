import type { ApplicantAddedEmailParams } from "../../lib/applicant-added-email.js";
export declare function mintCandidateLinks(applicationId: string): Promise<{
    viewUrl?: string;
    declineUrl?: string;
}>;
export type ApplicantAddedSendParams = ApplicantAddedEmailParams & {
    recipient: string;
};
export type ApplicantAddedSendResult = {
    ok: true;
    emailId: string;
} | {
    ok: false;
    error: string;
    retryable: boolean;
};
export declare function sendApplicantAddedEmail(params: ApplicantAddedSendParams, idempotencyKey: string): Promise<ApplicantAddedSendResult>;
