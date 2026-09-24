import { z } from "zod";
export declare function isSafeRedirect(v: string): boolean;
export declare const loginSchema: z.ZodObject<{
    email: z.ZodEmail;
    callbackURL: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type ILoginSchema = z.infer<typeof loginSchema>;
export declare const registerSchema: z.ZodObject<{
    name: z.ZodString;
    email: z.ZodEmail;
    callbackURL: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type IRegisterSchema = z.infer<typeof registerSchema>;
