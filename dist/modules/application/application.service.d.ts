import { applicationTable, candidateTable, jobTable } from "../../db/schema.js";
import type { CreateApplicationInput, GetApplicationsQuery } from "./application.schema.js";
export declare function toApplicationSummary(application: typeof applicationTable.$inferSelect, job: typeof jobTable.$inferSelect, candidate: typeof candidateTable.$inferSelect): {
    id: string;
    status: "applied" | "hired" | "interview" | "offer" | "rejected" | "screening";
    source: "admin" | "application" | "import";
    resume: string | null;
    createdAt: string;
    job: {
        id: string;
        title: string;
    };
    candidate: {
        id: string;
        name: string;
        email: string;
    };
};
export declare function createApplication(organizationId: string, organizationName: string, input: CreateApplicationInput): Promise<{
    id: string;
    status: "applied" | "hired" | "interview" | "offer" | "rejected" | "screening";
    source: "admin" | "application" | "import";
    resume: string | null;
    createdAt: string;
    job: {
        id: string;
        title: string;
    };
    candidate: {
        id: string;
        name: string;
        email: string;
    };
} | null>;
export type CreatedApplication = Awaited<ReturnType<typeof createApplication>>;
export declare function getApplications(organizationId: string, filter: GetApplicationsQuery): Promise<{
    id: string;
    status: "applied" | "hired" | "interview" | "offer" | "rejected" | "screening";
    source: "admin" | "application" | "import";
    resume: string | null;
    createdAt: string;
    job: {
        id: string;
        title: string;
    };
    candidate: {
        id: string;
        name: string;
        email: string;
    };
}[]>;
export type ApplicationList = Awaited<ReturnType<typeof getApplications>>;
export type ApplicationWithRelations = ApplicationList[number];
export declare function deleteApplication(organizationId: string, applicationId: string): Promise<{
    id: string;
    status: "applied" | "hired" | "interview" | "offer" | "rejected" | "screening";
    source: "admin" | "application" | "import";
    resume: string | null;
    createdAt: string;
    job: {
        id: string;
        title: string;
    };
    candidate: {
        id: string;
        name: string;
        email: string;
    };
} | null>;
export type DeletedApplication = Awaited<ReturnType<typeof deleteApplication>>;
