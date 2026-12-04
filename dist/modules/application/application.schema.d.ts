import z from "zod";
export declare const APPLICATION_STATUSES: readonly ["applied", "screening", "interview", "offer", "hired", "rejected"];
export declare const createApplicationSchema: z.ZodObject<{
    jobId: z.ZodUUID;
    candidateId: z.ZodUUID;
    status: z.ZodDefault<z.ZodOptional<z.ZodEnum<{
        applied: "applied";
        hired: "hired";
        interview: "interview";
        offer: "offer";
        rejected: "rejected";
        screening: "screening";
    }>>>;
    notes: z.ZodPipe<z.ZodOptional<z.ZodNullable<z.ZodString>>, z.ZodTransform<string | null, string | null | undefined>>;
    resumeKey: z.ZodPipe<z.ZodOptional<z.ZodNullable<z.ZodString>>, z.ZodTransform<string | null, string | null | undefined>>;
    resumeFileName: z.ZodPipe<z.ZodOptional<z.ZodNullable<z.ZodString>>, z.ZodTransform<string | null, string | null | undefined>>;
}, z.core.$strip>;
export type CreateApplicationInput = z.infer<typeof createApplicationSchema>;
export declare const getApplicationsQuerySchema: z.ZodObject<{
    status: z.ZodOptional<z.ZodEnum<{
        applied: "applied";
        hired: "hired";
        interview: "interview";
        offer: "offer";
        rejected: "rejected";
        screening: "screening";
    }>>;
    jobId: z.ZodOptional<z.ZodUUID>;
    candidateId: z.ZodOptional<z.ZodUUID>;
    confirmation: z.ZodDefault<z.ZodEnum<{
        confirmed: "confirmed";
        declined: "declined";
        expired: "expired";
        pending: "pending";
    }>>;
}, z.core.$strip>;
export type GetApplicationsQuery = z.infer<typeof getApplicationsQuerySchema>;
export declare const applicationIdParamSchema: z.ZodObject<{
    organizationId: z.ZodUUID;
    applicationId: z.ZodUUID;
}, z.core.$strip>;
export declare const applicationIdRouteParamSchema: z.ZodObject<{
    applicationId: z.ZodUUID;
}, z.core.$strip>;
