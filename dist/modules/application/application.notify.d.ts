import type { CreatedApplication } from "./application.service.js";
export declare function notifyCandidateApplicationCreated(application: NonNullable<CreatedApplication>, organizationName: string): Promise<void>;
