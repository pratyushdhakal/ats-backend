import type { PublicApplyInput } from "./public.schema.js";
export declare const CANDIDATE_SESSION_TTL_SECONDS: number;
export type PublicJobPreview = {
    id: string;
    title: string;
    description: string | null;
    location: string | null;
    workType: string;
    organizationName: string;
};
export type PublicJobRow = PublicJobPreview & {
    organizationId: string;
};
export declare function getPublicJobBySlug(slug: string): Promise<PublicJobRow | null>;
export type PublicApplyResult = {
    status: "confirmed" | "pending";
    jobTitle: string;
    organizationName: string;
    confirmToken?: string;
};
export declare function applyToPublicJob(slug: string, input: PublicApplyInput, sessionCookieToken?: string): Promise<PublicApplyResult | null>;
export type ConfirmApplicationResult = {
    state: "ok";
    sessionToken: string;
    jobTitle: string;
    organizationName: string;
    applicantName: string;
} | {
    state: "used" | "expired" | "not_found" | "declined";
};
export declare function confirmApplication(token: string): Promise<ConfirmApplicationResult>;
