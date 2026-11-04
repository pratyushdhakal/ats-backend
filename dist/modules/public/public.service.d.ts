import { applicationTable } from "../../db/schema.js";
import type { CandidateApplicationUpdateInput, PublicApplyInput } from "./public.schema.js";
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
    outcome: "created";
    status: "confirmed" | "pending";
    jobTitle: string;
    organizationName: string;
    confirmToken?: string;
    resendCooldownSeconds?: number;
    applicationId?: string;
} | {
    outcome: "pending_refreshed";
    status: "pending";
    snapshotChanged: boolean;
    jobTitle: string;
    organizationName: string;
    confirmToken?: string;
    resendCooldownSeconds?: number;
    applicationId?: string;
} | {
    outcome: "restarted";
    status: "pending";
    jobTitle: string;
    organizationName: string;
    confirmToken: string;
    resendCooldownSeconds?: number;
    applicationId?: string;
} | {
    outcome: "already_confirmed";
    status: "confirmed";
    jobTitle: string;
    organizationName: string;
} | {
    outcome: "declined";
    status: "declined";
    jobTitle: string;
    organizationName: string;
};
export declare function applyToPublicJob(slug: string, input: PublicApplyInput, sessionCookieToken?: string): Promise<PublicApplyResult | null>;
export type ResendConfirmResult = {
    outcome: "resent";
    status: "pending";
    jobTitle: string;
    organizationName: string;
    applicantName: string;
    confirmToken: string;
    resendCooldownSeconds: number;
    applicationId: string;
} | {
    outcome: "cooldown";
    status: "pending";
    jobTitle: string;
    organizationName: string;
    retryAfterSeconds: number;
} | {
    outcome: "already_confirmed";
    status: "confirmed";
    jobTitle: string;
    organizationName: string;
} | {
    outcome: "declined";
    status: "declined";
    jobTitle: string;
    organizationName: string;
} | {
    outcome: "noop";
    status: "pending";
    jobTitle: string;
    organizationName: string;
};
export declare function resendConfirmApplication(slug: string, email: string): Promise<ResendConfirmResult | null>;
export type PublicApplyStatusResult = {
    outcome: "pending";
    status: "pending";
    jobTitle: string;
    organizationName: string;
    emailSent: boolean;
    resendCooldownSeconds?: number;
} | {
    outcome: "already_confirmed";
    status: "confirmed";
    jobTitle: string;
    organizationName: string;
} | {
    outcome: "declined";
    status: "declined";
    jobTitle: string;
    organizationName: string;
} | {
    outcome: "noop";
    status: "pending";
    jobTitle: string;
    organizationName: string;
};
export declare function getPublicApplyStatus(slug: string, email: string): Promise<PublicApplyStatusResult | null>;
export declare function discardUnclaimedConfirmToken(applicationId: string, rawToken: string): Promise<void>;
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
export type ViewedApplication = {
    id: string;
    status: (typeof applicationTable.status.enumValues)[number];
    name: string;
    phone: string;
    resume: string | null;
    notes: string | null;
    jobTitle: string;
    organizationName: string;
};
export type ViewApplicationResult = {
    state: "ok";
    sessionToken: string;
    application: ViewedApplication;
} | {
    state: "expired" | "not_found";
};
export declare function viewApplication(token: string): Promise<ViewApplicationResult>;
export type UpdateOwnApplicationResult = {
    state: "ok";
    application: Omit<ViewedApplication, "jobTitle" | "organizationName">;
} | {
    state: "session_invalid";
} | {
    state: "forbidden";
};
export declare function updateOwnApplication(sessionCookieToken: string, applicationId: string, input: CandidateApplicationUpdateInput): Promise<UpdateOwnApplicationResult>;
export type DeclineApplicationResult = {
    state: "ok";
    jobTitle: string;
    organizationName: string;
    applicantName: string;
} | {
    state: "used" | "expired" | "not_found";
};
export declare function declineApplication(token: string): Promise<DeclineApplicationResult>;
