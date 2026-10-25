import z from "zod";
export declare const candidateEmailSchema: z.ZodEmail;
export declare const createCandidateSchema: z.ZodObject<{
    name: z.ZodString;
    email: z.ZodEmail;
    phone: z.ZodString;
}, z.core.$strip>;
export type CreateCandidateInput = z.infer<typeof createCandidateSchema>;
export type CreateCandidateRawInput = z.input<typeof createCandidateSchema>;
export declare const updateCandidateSchema: z.ZodObject<{
    name: z.ZodString;
    phone: z.ZodString;
}, z.core.$strip>;
export type UpdateCandidateInput = z.infer<typeof updateCandidateSchema>;
export declare const candidateIdParamSchema: z.ZodObject<{
    organizationId: z.ZodUUID;
    candidateId: z.ZodUUID;
}, z.core.$strip>;
export declare const candidateIdRouteParamSchema: z.ZodObject<{
    candidateId: z.ZodUUID;
}, z.core.$strip>;
export declare const CANDIDATE_SORT_FIELDS: readonly ["name", "email", "phone", "createdAt"];
export type CandidateSortField = (typeof CANDIDATE_SORT_FIELDS)[number];
export declare const CANDIDATE_SORT_ORDERS: readonly ["asc", "desc"];
export type CandidateSortOrder = (typeof CANDIDATE_SORT_ORDERS)[number];
export declare const getCandidatesQuerySchema: z.ZodObject<{
    excludeJobId: z.ZodOptional<z.ZodUUID>;
    sort: z.ZodOptional<z.ZodEnum<{
        createdAt: "createdAt";
        email: "email";
        name: "name";
        phone: "phone";
    }>>;
    order: z.ZodOptional<z.ZodEnum<{
        asc: "asc";
        desc: "desc";
    }>>;
    q: z.ZodPipe<z.ZodOptional<z.ZodString>, z.ZodTransform<string | undefined, string | undefined>>;
}, z.core.$strip>;
export type GetCandidatesQuery = z.infer<typeof getCandidatesQuerySchema>;
