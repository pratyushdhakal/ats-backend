export type ApplicantAddedEmailParams = {
    candidateName: string;
    jobTitle: string;
    organizationName: string;
    /**
     * Reusable (within TTL) "View / edit application" link. Optional because
     * the token insert is best-effort (application.notify.ts): a failed
     * insert still sends the email, just without the button.
     */
    viewUrl?: string;
    /**
     * Single-use "I didn't apply — cancel this application" link. Same best-effort rules.
     */
    declineUrl?: string;
};
export declare function getApplicantAddedEmailHtml(params: ApplicantAddedEmailParams): string;
export declare function getApplicantAddedEmailText(params: ApplicantAddedEmailParams): string;
