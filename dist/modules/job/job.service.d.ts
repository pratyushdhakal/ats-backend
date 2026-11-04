import type { CreateJobInput, GetJobsQuery, UpdateJobInput } from "./job.schema.js";
export declare function getJobs(organizationId: string, filter: GetJobsQuery): Promise<{
    id: string;
    organizationId: string;
    title: string;
    description: string;
    status: "active" | "closed" | "draft";
    workType: "hybrid" | "onsite" | "remote";
    location: string | null;
    maxCapacity: number | null;
    publicSlug: string | null;
    isPublic: boolean;
    createdAt: string;
    updatedAt: string;
    stats: {
        totalApplications: number;
        toReview: number;
        interviewing: number;
        hired: number;
    };
}[]>;
export declare function getJobById(organizationId: string, jobId: string): Promise<{
    applications: {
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
    }[];
    createdAt: string;
    description: string;
    id: string;
    isPublic: boolean;
    location: string | null;
    maxCapacity: number | null;
    organizationId: string;
    publicSlug: string | null;
    status: "active" | "closed" | "draft";
    title: string;
    updatedAt: string;
    workType: "hybrid" | "onsite" | "remote";
} | undefined>;
export declare function createJob(organizationId: string, input: CreateJobInput): Promise<{
    createdAt: string;
    description: string;
    id: string;
    isPublic: boolean;
    location: string | null;
    maxCapacity: number | null;
    organizationId: string;
    publicSlug: string | null;
    status: "active" | "closed" | "draft";
    title: string;
    updatedAt: string;
    workType: "hybrid" | "onsite" | "remote";
}>;
export declare function updateJob(organizationId: string, jobId: string, input: UpdateJobInput): Promise<{
    id: string;
    organizationId: string;
    title: string;
    description: string;
    status: "active" | "closed" | "draft";
    workType: "hybrid" | "onsite" | "remote";
    location: string | null;
    maxCapacity: number | null;
    publicSlug: string | null;
    isPublic: boolean;
    createdAt: string;
    updatedAt: string;
}>;
export declare function deleteJob(organizationId: string, jobId: string): Promise<{
    createdAt: string;
    description: string;
    id: string;
    isPublic: boolean;
    location: string | null;
    maxCapacity: number | null;
    organizationId: string;
    publicSlug: string | null;
    status: "active" | "closed" | "draft";
    title: string;
    updatedAt: string;
    workType: "hybrid" | "onsite" | "remote";
}>;
export type JobList = Awaited<ReturnType<typeof getJobs>>;
export type JobWithStats = JobList[number];
