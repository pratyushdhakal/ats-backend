import { z } from "zod";
export declare const loginSchema: z.ZodObject<{
    email: z.ZodEmail;
}, z.core.$strip>;
export type ILoginSchema = z.infer<typeof loginSchema>;
export declare const registerSchema: z.ZodObject<{
    name: z.ZodString;
    email: z.ZodEmail;
}, z.core.$strip>;
export type IRegisterSchema = z.infer<typeof registerSchema>;
