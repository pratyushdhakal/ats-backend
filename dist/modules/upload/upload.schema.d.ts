import z from "zod";
import { type UploadTarget } from "./cloudinary.js";
export declare const MAX_UPLOAD_BYTES: number;
export declare const RESUME_MIME_TYPES: readonly string[];
export declare const AVATAR_MIME_TYPES: readonly string[];
export declare const uploadSignatureSchema: z.ZodObject<{
    target: z.ZodEnum<{
        avatar: "avatar";
        resume: "resume";
    }>;
    contentType: z.ZodString;
    size: z.ZodNumber;
}, z.core.$strip>;
export declare const resumeUploadSignatureSchema: z.ZodObject<{
    contentType: z.ZodString;
    size: z.ZodNumber;
}, z.core.$strip>;
export type UploadSignatureInput = z.infer<typeof uploadSignatureSchema>;
export type ResumeUploadSignatureInput = z.infer<typeof resumeUploadSignatureSchema>;
export declare function assertUploadSize(size: number): void;
export declare function assertUploadContentType(target: UploadTarget, contentType: string): void;
