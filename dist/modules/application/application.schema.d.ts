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
    notes: z.ZodOptional<z.ZodString>;
    resume: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type CreateApplicationInput = z.infer<typeof createApplicationSchema>;
