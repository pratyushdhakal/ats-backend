import z from "zod";
export declare const createJobSchema: z.ZodObject<{
    title: z.ZodString;
    description: z.ZodString;
    status: z.ZodEnum<{
        active: "active";
        closed: "closed";
        draft: "draft";
    }>;
    workType: z.ZodEnum<{
        hybrid: "hybrid";
        onsite: "onsite";
        remote: "remote";
    }>;
    location: z.ZodPipe<z.ZodOptional<z.ZodNullable<z.ZodString>>, z.ZodTransform<string | null, string | null | undefined>>;
    maxCapacity: z.ZodPipe<z.ZodOptional<z.ZodNullable<z.ZodNumber>>, z.ZodTransform<number | null, number | null | undefined>>;
}, z.core.$strip>;
export type CreateJobInput = z.infer<typeof createJobSchema>;
export type CreateJobRawInput = z.input<typeof createJobSchema>;
export declare const updateJobSchema: z.ZodObject<{
    title: z.ZodString;
    description: z.ZodString;
    status: z.ZodEnum<{
        active: "active";
        closed: "closed";
        draft: "draft";
    }>;
    workType: z.ZodEnum<{
        hybrid: "hybrid";
        onsite: "onsite";
        remote: "remote";
    }>;
    location: z.ZodPipe<z.ZodOptional<z.ZodNullable<z.ZodString>>, z.ZodTransform<string | null, string | null | undefined>>;
    maxCapacity: z.ZodPipe<z.ZodOptional<z.ZodNullable<z.ZodNumber>>, z.ZodTransform<number | null, number | null | undefined>>;
}, z.core.$strip>;
export type UpdateJobInput = z.infer<typeof updateJobSchema>;
export declare const jobIdParamSchema: z.ZodObject<{
    organizationId: z.ZodUUID;
    jobId: z.ZodUUID;
}, z.core.$strip>;
export declare const jobIdRouteParamSchema: z.ZodObject<{
    jobId: z.ZodUUID;
}, z.core.$strip>;
export declare const getJobsQuerySchema: z.ZodObject<{
    status: z.ZodOptional<z.ZodEnum<{
        active: "active";
        closed: "closed";
        draft: "draft";
    }>>;
    workType: z.ZodOptional<z.ZodEnum<{
        hybrid: "hybrid";
        onsite: "onsite";
        remote: "remote";
    }>>;
    q: z.ZodPipe<z.ZodOptional<z.ZodString>, z.ZodTransform<string | undefined, string | undefined>>;
    excludeCandidateId: z.ZodOptional<z.ZodUUID>;
}, z.core.$strip>;
export type GetJobsQuery = z.infer<typeof getJobsQuerySchema>;
