import z from "zod";
export declare const publicApplySchema: z.ZodObject<{
    name: z.ZodString;
    email: z.ZodEmail;
    phone: z.ZodString;
    notes: z.ZodPipe<z.ZodOptional<z.ZodNullable<z.ZodString>>, z.ZodTransform<string | null, string | null | undefined>>;
    resumeKey: z.ZodPipe<z.ZodOptional<z.ZodNullable<z.ZodString>>, z.ZodTransform<string | null, string | null | undefined>>;
    resumeFileName: z.ZodPipe<z.ZodOptional<z.ZodNullable<z.ZodString>>, z.ZodTransform<string | null | undefined, string | null | undefined>>;
}, z.core.$strip>;
export type PublicApplyInput = z.infer<typeof publicApplySchema>;
export declare const publicSlugParamSchema: z.ZodObject<{
    slug: z.ZodString;
}, z.core.$strip>;
export declare const publicConfirmSchema: z.ZodObject<{
    token: z.ZodString;
}, z.core.$strip>;
export declare const publicDeclineSchema: z.ZodObject<{
    token: z.ZodString;
}, z.core.$strip>;
export declare const publicCandidateSessionSchema: z.ZodObject<{
    token: z.ZodString;
}, z.core.$strip>;
export declare const publicApplyResendSchema: z.ZodObject<{
    email: z.ZodEmail;
}, z.core.$strip>;
export declare const candidateApplicationUpdateSchema: z.ZodObject<{
    name: z.ZodOptional<z.ZodString>;
    phone: z.ZodOptional<z.ZodString>;
    notes: z.ZodPipe<z.ZodOptional<z.ZodNullable<z.ZodString>>, z.ZodTransform<string | null | undefined, string | null | undefined>>;
    resumeKey: z.ZodPipe<z.ZodOptional<z.ZodNullable<z.ZodString>>, z.ZodTransform<string | null | undefined, string | null | undefined>>;
    resumeFileName: z.ZodPipe<z.ZodOptional<z.ZodNullable<z.ZodString>>, z.ZodTransform<string | null | undefined, string | null | undefined>>;
}, z.core.$strip>;
export type CandidateApplicationUpdateInput = z.infer<typeof candidateApplicationUpdateSchema>;
