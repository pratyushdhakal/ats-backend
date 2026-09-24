import type { CreateJobInput, UpdateJobInput } from "./job.schema.js";
export declare function getJobs(organizationId: string): Promise<{
    id: string;
    organizationId: string;
    title: string;
    description: string;
    status: "active" | "closed" | "draft";
    workType: "hybrid" | "onsite" | "remote";
    location: string | null;
    maxCapacity: number | null;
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
        candidateId: string;
        createdAt: string;
        jobId: string;
        notes: string | null;
        resume: string | null;
        status: "applied" | "hired" | "interview" | "offer" | "rejected" | "screening";
        updatedAt: string;
    }[];
    createdAt: string;
    description: string;
    id: string;
    location: string | null;
    maxCapacity: number | null;
    organizationId: string;
    status: "active" | "closed" | "draft";
    title: string;
    updatedAt: string;
    workType: "hybrid" | "onsite" | "remote";
} | undefined>;
export declare function createJob(organizationId: string, input: CreateJobInput): Promise<{
    createdAt: string;
    description: string;
    id: string;
    location: string | null;
    maxCapacity: number | null;
    organizationId: string;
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
    createdAt: string;
    updatedAt: string;
}>;
export declare function deleteJob(organizationId: string, jobId: string): Promise<{
    createdAt: string;
    description: string;
    id: string;
    location: string | null;
    maxCapacity: number | null;
    organizationId: string;
    status: "active" | "closed" | "draft";
    title: string;
    updatedAt: string;
    workType: "hybrid" | "onsite" | "remote";
}>;
export type JobList = Awaited<ReturnType<typeof getJobs>>;
export type JobWithStats = JobList[number];
