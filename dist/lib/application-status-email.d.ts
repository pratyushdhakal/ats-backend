export type ApplicationStatusEmailVariant = "pending" | "expired" | "declined";
export type ApplicationStatusEmailParams = {
    candidateName: string;
    jobTitle: string;
    organizationName: string;
    variant: ApplicationStatusEmailVariant;
    /**
     * Reusable (within TTL) "View / edit application" link. Optional because
     * the token insert is best-effort (application.notify.ts): a failed insert
     * still sends the email, just without the button.
     */
    viewUrl?: string;
    /**
     * Single-use "I didn't apply — cancel this application" link. Same
     * best-effort rules.
     */
    declineUrl?: string;
};
export declare function getApplicationStatusEmailSubject(params: ApplicationStatusEmailParams): string;
export declare function getApplicationStatusEmailHtml(params: ApplicationStatusEmailParams): string;
export declare function getApplicationStatusEmailText(params: ApplicationStatusEmailParams): string;
