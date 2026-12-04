import { applicationTable } from "../../db/schema.js";
import type { CandidateApplicationUpdateInput, PublicApplyInput } from "./public.schema.js";
export declare const CANDIDATE_SESSION_TTL_SECONDS: number;
export type ConfirmEmailLedger = {
    sentInWindow: number;
    lastSentAt: string | null;
    floorRemainingMs: number;
    capReached: boolean;
    capRetryAfterSeconds: number;
};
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
export declare function getPublicApplyOrganizationId(slug: string): Promise<string | null>;
export type PublicApplyResult = {
    outcome: "created";
    status: "confirmed" | "pending";
    jobTitle: string;
    organizationName: string;
    confirmToken?: string;
    resendCooldownSeconds?: number;
    applicationId?: string;
    canManage: boolean;
} | {
    outcome: "pending_refreshed";
    status: "pending";
    snapshotChanged: boolean;
    jobTitle: string;
    organizationName: string;
    confirmToken?: string;
    resendCooldownSeconds?: number;
    resendLimitReached?: boolean;
    resendRetryAfterSeconds?: number;
    applicationId?: string;
    canManage: boolean;
} | {
    outcome: "restarted";
    status: "pending";
    jobTitle: string;
    organizationName: string;
    confirmToken: string;
    resendCooldownSeconds?: number;
    applicationId?: string;
    canManage: boolean;
} | {
    outcome: "already_confirmed";
    status: "confirmed";
    jobTitle: string;
    organizationName: string;
    applicationId: string;
    canManage: boolean;
} | {
    outcome: "confirmed_instantly";
    status: "confirmed";
    jobTitle: string;
    organizationName: string;
    applicationId: string;
    canManage: boolean;
} | {
    outcome: "declined";
    status: "declined";
    jobTitle: string;
    organizationName: string;
} | {
    outcome: "invalid_resume";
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
    outcome: "limit_reached";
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
    resendLimitReached?: boolean;
    resendRetryAfterSeconds?: number;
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
    applicationId: string;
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
    confirmationStatus: (typeof applicationTable.confirmationStatus.enumValues)[number];
    appliedAt: string;
    name: string;
    phone: string;
    notes: string | null;
    hasResume: boolean;
    resumeFileName: string | null;
    jobTitle: string;
    organizationName: string;
    jobPublicSlug: string | null;
};
export type CreateCandidateSessionResult = {
    state: "ok";
    sessionToken: string;
    applicationId: string;
} | {
    state: "expired";
} | {
    state: "not_found";
} | {
    state: "application_expired";
    jobPublicSlug: string | null;
    organizationName: string;
    jobTitle: string;
};
export declare function createCandidateSession(token: string, sessionCookieToken?: string): Promise<CreateCandidateSessionResult>;
export type GetOwnApplicationResult = {
    state: "ok";
    application: ViewedApplication;
} | {
    state: "session_invalid";
} | {
    state: "forbidden";
} | {
    state: "declined";
} | {
    state: "expired";
    jobPublicSlug: string | null;
    organizationName: string;
    jobTitle: string;
};
export declare function getOwnApplication(sessionCookieToken: string, applicationId: string): Promise<GetOwnApplicationResult>;
export type OwnApplicationResumeContext = {
    state: "ok";
    applicantName: string;
    resumeKey: string | null;
    resumeFileName: string | null;
    organizationId: string;
} | {
    state: "session_invalid" | "forbidden" | "declined" | "expired";
};
export declare function getOwnApplicationResumeContext(sessionCookieToken: string, applicationId: string): Promise<OwnApplicationResumeContext>;
export type UpdateOwnApplicationResult = {
    state: "ok";
    application: Omit<ViewedApplication, "jobTitle" | "organizationName" | "jobPublicSlug">;
    replacedResumeKey?: string;
} | {
    state: "session_invalid";
} | {
    state: "forbidden";
} | {
    state: "invalid_resume";
} | {
    state: "declined";
} | {
    state: "expired";
    jobPublicSlug: string | null;
    jobTitle: string | null;
    organizationName: string | null;
};
export declare function updateOwnApplication(sessionCookieToken: string, applicationId: string, input: CandidateApplicationUpdateInput): Promise<UpdateOwnApplicationResult>;
export type ConfirmOwnApplicationResult = {
    state: "ok";
    application: ViewedApplication;
} | {
    state: "session_invalid";
} | {
    state: "forbidden";
} | {
    state: "declined";
} | {
    state: "expired";
    jobPublicSlug: string | null;
    jobTitle: string | null;
    organizationName: string | null;
};
export declare function confirmOwnApplication(sessionCookieToken: string, applicationId: string): Promise<ConfirmOwnApplicationResult>;
export type DeclineOwnApplicationResult = {
    state: "ok";
} | {
    state: "session_invalid";
} | {
    state: "forbidden";
} | {
    state: "declined";
} | {
    state: "expired";
    jobPublicSlug: string | null;
    jobTitle: string | null;
    organizationName: string | null;
};
export declare function declineOwnApplication(sessionCookieToken: string, applicationId: string): Promise<DeclineOwnApplicationResult>;
export type DeclineApplicationResult = {
    state: "ok";
    jobTitle: string;
    organizationName: string;
    applicantName: string;
} | {
    state: "used" | "expired" | "not_found";
} | {
    state: "application_expired";
    jobPublicSlug: string | null;
    organizationName: string;
    jobTitle: string;
};
export declare function declineApplication(token: string): Promise<DeclineApplicationResult>;
