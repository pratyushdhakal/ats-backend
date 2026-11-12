import type { CreatedApplication } from "./application.service.js";
export declare function mintCandidateLinks(applicationId: string): Promise<{
    viewUrl?: string;
    declineUrl?: string;
}>;
export declare function notifyCandidateApplicationCreated(application: NonNullable<CreatedApplication>, organizationName: string): Promise<void>;
