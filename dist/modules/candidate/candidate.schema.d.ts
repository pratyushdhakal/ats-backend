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
