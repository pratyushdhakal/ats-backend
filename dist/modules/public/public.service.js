import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { db } from "../../db/index.js";
import { applicationTable, applicationTokenTable, candidateSessionTable, candidateTable, jobTable, organizationTable, } from "../../db/schema.js";
import { generateToken, hashToken } from "../../lib/token.js";
// ---------------------------------------------------------------
// Public apply flow — the no-login candidate journey.
//
// Trust model ("did the person behind this browser prove they own the
// email?"):
//   1. First submit from an unknown browser -> application stays
//      `pending` and one ApplicationToken is issued; the RAW token
//      exists only inside the emailed link, the DB stores sha256.
//   2. Clicking the link (24h, single use) -> the linked pending
//      application flips to `confirmed` and a CandidateSession row is
//      created; its RAW token is set as an httpOnly cookie.
//   3. The next submit from a browser holding a valid session cookie
//      skips the email step entirely (straight to `confirmed`) and
//      slides the session forward: expiry = now + 90d again.
//
// ---------------------------------------------------------------
// CONFIRM-EMAIL COOLDOWN — the one server-side rate limit on public
// emails, anchored to the LIVE confirm token's createdAt:
//
//   * every token row that SURVIVED post-commit is a DELIVERED email
//     (the notify layer discards mints whose send failed), so a
//     surviving unclaimed + unexpired token IS "the last email went
//     out at T and its link is still live";
//   * inside CONFIRM_RESEND_COOLDOWN_MS from T, resubmits/reseands
//     reuse that link silently (no mint, no email) or get the
//     remaining window back for the countdown;
//   * past T + window (or nothing live — failed last send, expired
//     link), the next submit/resend mints + emails afresh, restarting
//     the window on delivery.
//
// Enforcement is 100% server-side; clients only ever render numbers
// the server hands them. Tune the limit by editing this one constant.
// ---------------------------------------------------------------
const CONFIRM_RESEND_COOLDOWN_MS = 60 * 60 * 1000;
const CONFIRM_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const CANDIDATE_SESSION_TTL_MS = 90 * 24 * 60 * 60 * 1000;
export const CANDIDATE_SESSION_TTL_SECONDS = Math.floor(CANDIDATE_SESSION_TTL_MS / 1000);
const jobPreviewColumns = {
    id: jobTable.id,
    title: jobTable.title,
    description: jobTable.description,
    location: jobTable.location,
    workType: jobTable.workType,
    organizationName: organizationTable.name,
    organizationId: jobTable.organizationId,
};
const activePublicJobFilter = (slugColumn) => and(eq(jobTable.publicSlug, slugColumn), eq(jobTable.status, "active"), eq(jobTable.isPublic, true));
export async function getPublicJobBySlug(slug) {
    const [job] = await db
        .select(jobPreviewColumns)
        .from(jobTable)
        .innerJoin(organizationTable, eq(jobTable.organizationId, organizationTable.id))
        .where(activePublicJobFilter(slug))
        .limit(1);
    return job ?? null;
}
export async function applyToPublicJob(slug, input, sessionCookieToken) {
    return db.transaction(async (tx) => {
        const [job] = await tx
            .select(jobPreviewColumns)
            .from(jobTable)
            .innerJoin(organizationTable, eq(jobTable.organizationId, organizationTable.id))
            .where(activePublicJobFilter(slug))
            .limit(1);
        if (!job)
            return null;
        // Identity: one row per (org, email). The stored unique is on the raw
        // email (case-sensitive), so SQL matches case-insensitively and new
        // rows are lowercased up front. No FOR UPDATE lock: the plain INSERT
        // + the (job, candidate) unique + the 23505 -> 409 mapping handle the
        // double-submit race, mirroring createApplication.
        const [existingCandidate] = await tx
            .select()
            .from(candidateTable)
            .where(and(eq(candidateTable.organizationId, job.organizationId), sql `lower(${candidateTable.email}) = ${input.email}`))
            .limit(1);
        // "This browser already proved it's this person": cookie token ->
        // sha256 -> an unexpired session row owned by the candidate. Sliding
        // window: every use re-anchors expiry at now + 90d.
        async function isTrustedBrowser(token, candidateId) {
            if (!token)
                return false;
            const [session] = await tx
                .select({ id: candidateSessionTable.id })
                .from(candidateSessionTable)
                .where(and(eq(candidateSessionTable.candidateId, candidateId), eq(candidateSessionTable.tokenHash, hashToken(token)), gt(candidateSessionTable.expiresAt, new Date().toISOString())))
                .limit(1);
            if (!session)
                return false;
            await tx
                .update(candidateSessionTable)
                .set({
                lastUsedAt: new Date().toISOString(),
                expiresAt: new Date(Date.now() + CANDIDATE_SESSION_TTL_MS).toISOString(),
            })
                .where(eq(candidateSessionTable.id, session.id));
            return true;
        }
        // Minting-is-the-email rule — see public.service.ts: a confirm email
        // only goes out when a token is MINTED (raw tokens are never
        // stored, so re-sending always means re-minting).
        async function mintConfirmToken(applicationId) {
            // Invalidate any lingering confirm rows (stale-but-unclaimed) so
            // exactly one live confirm token exists per application at a time.
            await tx
                .update(applicationTokenTable)
                .set({ usedAt: new Date().toISOString() })
                .where(and(eq(applicationTokenTable.applicationId, applicationId), eq(applicationTokenTable.purpose, "confirm"), isNull(applicationTokenTable.usedAt)));
            const confirmToken = generateToken();
            await tx.insert(applicationTokenTable).values({
                applicationId,
                tokenHash: hashToken(confirmToken),
                purpose: "confirm",
                expiresAt: new Date(Date.now() + CONFIRM_TOKEN_TTL_MS).toISOString(),
            });
            return confirmToken;
        }
        // Fresh pair creation (candidate took from a bare row or brand-new) —
        // identical to the original flow, factored because both branches use it.
        async function createBornPendingOrTrusted(candidateId) {
            const trusted = await isTrustedBrowser(sessionCookieToken, candidateId);
            const status = trusted ? "confirmed" : "pending";
            const [application] = await tx
                .insert(applicationTable)
                .values({
                jobId: job.id,
                candidateId,
                // Snapshot: what THIS submission said. Never auto-synced from
                // candidate, so an admin renaming the candidate won't rewrite it.
                applicantName: input.name,
                applicantEmail: existingCandidate?.email ?? input.email,
                applicantPhone: input.phone,
                resume: input.resume ?? null,
                notes: input.notes ?? null,
                status: "applied",
                source: "application",
                confirmationStatus: status,
                confirmedAt: trusted ? new Date().toISOString() : null,
            })
                .returning();
            // A trusted browser skips the email step, so this application is born
            // `confirmed`. Apply the same profile-sync rule as confirmApplication:
            // the newest confirmed submission wins.
            if (trusted) {
                await tx
                    .update(candidateTable)
                    .set({
                    hasConfirmedApplication: true,
                    name: input.name,
                    phone: input.phone,
                })
                    .where(eq(candidateTable.id, candidateId));
            }
            const confirmToken = trusted ? undefined : await mintConfirmToken(application.id);
            return {
                outcome: "created",
                status,
                jobTitle: job.title,
                organizationName: job.organizationName,
                ...(confirmToken
                    ? {
                        confirmToken,
                        applicationId: application.id,
                        // A mint just happened → the full resend window starts now.
                        resendCooldownSeconds: Math.ceil(CONFIRM_RESEND_COOLDOWN_MS / 1000),
                    }
                    : {}),
            };
        }
        if (!existingCandidate) {
            const [created] = await tx
                .insert(candidateTable)
                .values({
                organizationId: job.organizationId,
                name: input.name,
                email: input.email,
                // candidate.phone is NOT NULL; the public form requires it.
                phone: input.phone,
                source: "application",
            })
                .returning();
            return await createBornPendingOrTrusted(created.id);
        }
        const candidate = existingCandidate;
        // The pair row, if any, is locked so concurrent submits, an eventual
        // sweeper and an admin promote serialize instead of interleaving writes.
        const [pair] = await tx
            .select({
            id: applicationTable.id,
            applicantName: applicationTable.applicantName,
            applicantPhone: applicationTable.applicantPhone,
            resume: applicationTable.resume,
            notes: applicationTable.notes,
            status: applicationTable.status,
            confirmationStatus: applicationTable.confirmationStatus,
        })
            .from(applicationTable)
            .where(and(eq(applicationTable.jobId, job.id), eq(applicationTable.candidateId, candidate.id)))
            .limit(1)
            .for("update");
        if (!pair) {
            // Candidate exists (bare admin lead, or applied elsewhere) but this
            // job is new to them — same as the fresh-creation path.
            return await createBornPendingOrTrusted(candidate.id);
        }
        const context = {
            jobTitle: job.title,
            organizationName: job.organizationName,
        };
        switch (pair.confirmationStatus) {
            case "confirmed":
                // No writes, no email — the candidate may resubmit freely here
                // without ever touching their verified application.
                return { outcome: "already_confirmed", status: "confirmed", ...context };
            case "declined":
                // Explicit opt-out stays locked; admin re-link is the unlock.
                return { outcome: "declined", status: "declined", ...context };
            case "expired": {
                // Window lapsed — restart, not rejection. The same row recycles
                // back to pending; the fresh submission becomes the snapshot.
                await tx
                    .update(applicationTable)
                    .set({
                    applicantName: input.name,
                    applicantPhone: input.phone,
                    resume: input.resume ?? null,
                    notes: input.notes ?? null,
                    confirmationStatus: "pending",
                    confirmedAt: null,
                })
                    .where(eq(applicationTable.id, pair.id));
                const confirmToken = await mintConfirmToken(pair.id);
                return {
                    outcome: "restarted",
                    status: "pending",
                    jobTitle: job.title,
                    organizationName: job.organizationName,
                    applicationId: pair.id,
                    confirmToken,
                    // An expired link is outside any cooldown window by
                    // definition — this mint starts a fresh one.
                    resendCooldownSeconds: Math.ceil(CONFIRM_RESEND_COOLDOWN_MS / 1000),
                };
            }
            case "pending": {
                // A trusted session THIS candidate created is proof they own the
                // email — upgrade instead of emailing them again.
                if (await isTrustedBrowser(sessionCookieToken, candidate.id)) {
                    const now = new Date().toISOString();
                    await tx
                        .update(applicationTable)
                        .set({
                        applicantName: input.name,
                        applicantPhone: input.phone,
                        resume: input.resume ?? null,
                        notes: input.notes ?? null,
                        confirmationStatus: "confirmed",
                        confirmedAt: now,
                    })
                        .where(eq(applicationTable.id, pair.id));
                    await tx
                        .update(candidateTable)
                        .set({ hasConfirmedApplication: true, name: input.name, phone: input.phone })
                        .where(eq(candidateTable.id, candidate.id));
                    return { outcome: "already_confirmed", status: "confirmed", ...context };
                }
                const snapshotChanged = input.name !== pair.applicantName ||
                    input.phone !== pair.applicantPhone ||
                    (input.resume ?? null) !== pair.resume ||
                    (input.notes ?? null) !== pair.notes;
                if (snapshotChanged) {
                    // The pending row is THEIR draft — a resubmit that differs is
                    // an update, not a duplicate. Admin fields (stage/status) stay.
                    await tx
                        .update(applicationTable)
                        .set({
                        applicantName: input.name,
                        applicantPhone: input.phone,
                        resume: input.resume ?? null,
                        notes: input.notes ?? null,
                    })
                        .where(eq(applicationTable.id, pair.id));
                }
                // Cooldown gate (see the header comment): a surviving live token
                // IS the anchored "last DELIVERED email" — every mint the notify
                // layer failed to deliver gets discarded post-commit, so nothing
                // else can occupy this slot. Inside the window: snapshot updates
                // land (above), but NO mint/email — the emailed link is still
                // live and re-emailing is what the window exists to prevent.
                // Outside it (or nothing live — last send failed / link
                // expired): a fresh mint + email ships with this submit and the
                // window restarts on delivery.
                const [liveToken] = await tx
                    .select({ createdAt: applicationTokenTable.createdAt })
                    .from(applicationTokenTable)
                    .where(and(eq(applicationTokenTable.applicationId, pair.id), eq(applicationTokenTable.purpose, "confirm"), isNull(applicationTokenTable.usedAt), gt(applicationTokenTable.expiresAt, new Date().toISOString())))
                    .orderBy(desc(applicationTokenTable.createdAt))
                    .limit(1);
                if (liveToken) {
                    const elapsed = Date.now() - new Date(liveToken.createdAt).getTime();
                    const cooldownRemaining = CONFIRM_RESEND_COOLDOWN_MS - elapsed;
                    if (cooldownRemaining > 0) {
                        // In-window silent reuse: "your earlier link still works".
                        // resendCooldownSeconds carries the server-truth remainder
                        // so the panel's button restores its countdown even after a
                        // page refresh.
                        return {
                            outcome: "pending_refreshed",
                            status: "pending",
                            snapshotChanged,
                            jobTitle: job.title,
                            organizationName: job.organizationName,
                            resendCooldownSeconds: Math.ceil(cooldownRemaining / 1000),
                        };
                    }
                    // Window over, link still usable — mintConfirmToken replaces
                    // it so exactly one live row exists per pair (single-live-mint
                    // invariant).
                }
                const confirmToken = await mintConfirmToken(pair.id);
                return {
                    outcome: "pending_refreshed",
                    status: "pending",
                    snapshotChanged,
                    jobTitle: job.title,
                    organizationName: job.organizationName,
                    applicationId: pair.id,
                    confirmToken,
                    resendCooldownSeconds: Math.ceil(CONFIRM_RESEND_COOLDOWN_MS / 1000),
                };
            }
        }
    });
}
export async function resendConfirmApplication(slug, email) {
    return db.transaction(async (tx) => {
        const [job] = await tx
            .select(jobPreviewColumns)
            .from(jobTable)
            .innerJoin(organizationTable, eq(jobTable.organizationId, organizationTable.id))
            .where(activePublicJobFilter(slug))
            .limit(1);
        if (!job)
            return null;
        const context = {
            jobTitle: job.title,
            organizationName: job.organizationName,
        };
        const [candidate] = await tx
            .select({ id: candidateTable.id })
            .from(candidateTable)
            .where(and(eq(candidateTable.organizationId, job.organizationId), sql `lower(${candidateTable.email}) = ${email}`))
            .limit(1);
        if (!candidate)
            return { outcome: "noop", status: "pending", ...context };
        const [pair] = await tx
            .select({
            id: applicationTable.id,
            confirmationStatus: applicationTable.confirmationStatus,
            applicantName: applicationTable.applicantName,
        })
            .from(applicationTable)
            .where(and(eq(applicationTable.jobId, job.id), eq(applicationTable.candidateId, candidate.id)))
            .limit(1)
            .for("update");
        if (!pair)
            return { outcome: "noop", status: "pending", ...context };
        switch (pair.confirmationStatus) {
            case "confirmed":
                return {
                    outcome: "already_confirmed",
                    status: "confirmed",
                    ...context,
                };
            case "declined":
                return { outcome: "declined", status: "declined", ...context };
            case "pending":
            case "expired": {
                // Cooldown against the same ledger the submit path uses: a
                // surviving live confirm token = the last DELIVERED email.
                // Inside the window this endpoint stays locked and hands back
                // the server-truth remainder for the button countdown; past it
                // (or nothing live — failed last send / expired link) the
                // resend mints + emails a fresh link, restarting the window.
                const [liveToken] = await tx
                    .select({ createdAt: applicationTokenTable.createdAt })
                    .from(applicationTokenTable)
                    .where(and(eq(applicationTokenTable.applicationId, pair.id), eq(applicationTokenTable.purpose, "confirm"), isNull(applicationTokenTable.usedAt), gt(applicationTokenTable.expiresAt, new Date().toISOString())))
                    .orderBy(desc(applicationTokenTable.createdAt))
                    .limit(1);
                if (liveToken &&
                    Date.now() - new Date(liveToken.createdAt).getTime() <
                        CONFIRM_RESEND_COOLDOWN_MS) {
                    const cooldownRemaining = Math.ceil((CONFIRM_RESEND_COOLDOWN_MS -
                        (Date.now() - new Date(liveToken.createdAt).getTime())) /
                        1000);
                    return {
                        outcome: "cooldown",
                        status: "pending",
                        jobTitle: job.title,
                        organizationName: job.organizationName,
                        retryAfterSeconds: cooldownRemaining,
                    };
                }
                // An expired row whose owner returns: recycle to pending (the
                // snapshot stands — resend carries no form data), then mint.
                if (pair.confirmationStatus === "expired") {
                    await tx
                        .update(applicationTable)
                        .set({ confirmationStatus: "pending", confirmedAt: null })
                        .where(eq(applicationTable.id, pair.id));
                }
                await tx
                    .update(applicationTokenTable)
                    .set({ usedAt: new Date().toISOString() })
                    .where(and(eq(applicationTokenTable.applicationId, pair.id), eq(applicationTokenTable.purpose, "confirm"), isNull(applicationTokenTable.usedAt)));
                const confirmToken = generateToken();
                await tx.insert(applicationTokenTable).values({
                    applicationId: pair.id,
                    tokenHash: hashToken(confirmToken),
                    purpose: "confirm",
                    expiresAt: new Date(Date.now() + CONFIRM_TOKEN_TTL_MS).toISOString(),
                });
                return {
                    outcome: "resent",
                    status: "pending",
                    jobTitle: job.title,
                    organizationName: job.organizationName,
                    applicantName: pair.applicantName,
                    applicationId: pair.id,
                    confirmToken,
                    resendCooldownSeconds: Math.ceil(CONFIRM_RESEND_COOLDOWN_MS / 1000),
                };
            }
        }
    });
}
export async function getPublicApplyStatus(slug, email) {
    const [job] = await db
        .select(jobPreviewColumns)
        .from(jobTable)
        .innerJoin(organizationTable, eq(jobTable.organizationId, organizationTable.id))
        .where(activePublicJobFilter(slug))
        .limit(1);
    if (!job)
        return null;
    const context = {
        jobTitle: job.title,
        organizationName: job.organizationName,
    };
    const [candidate] = await db
        .select({ id: candidateTable.id })
        .from(candidateTable)
        .where(and(eq(candidateTable.organizationId, job.organizationId), sql `lower(${candidateTable.email}) = ${email}`))
        .limit(1);
    if (!candidate)
        return { outcome: "noop", status: "pending", ...context };
    const [pair] = await db
        .select({
        id: applicationTable.id,
        confirmationStatus: applicationTable.confirmationStatus,
    })
        .from(applicationTable)
        .where(and(eq(applicationTable.jobId, job.id), eq(applicationTable.candidateId, candidate.id)))
        .limit(1);
    if (!pair)
        return { outcome: "noop", status: "pending", ...context };
    if (pair.confirmationStatus === "confirmed") {
        return { outcome: "already_confirmed", status: "confirmed", ...context };
    }
    if (pair.confirmationStatus === "declined") {
        return { outcome: "declined", status: "declined", ...context };
    }
    // Pending or expired — is there a live (delivered + unclaimed +
    // unexpired) link, and how much of its resend window is left?
    const [liveToken] = await db
        .select({ createdAt: applicationTokenTable.createdAt })
        .from(applicationTokenTable)
        .where(and(eq(applicationTokenTable.applicationId, pair.id), eq(applicationTokenTable.purpose, "confirm"), isNull(applicationTokenTable.usedAt), gt(applicationTokenTable.expiresAt, new Date().toISOString())))
        .orderBy(desc(applicationTokenTable.createdAt))
        .limit(1);
    if (!liveToken) {
        return { outcome: "pending", status: "pending", emailSent: false, ...context };
    }
    const elapsed = Date.now() - new Date(liveToken.createdAt).getTime();
    const cooldownRemaining = CONFIRM_RESEND_COOLDOWN_MS - elapsed;
    return {
        outcome: "pending",
        status: "pending",
        emailSent: true,
        ...(cooldownRemaining > 0
            ? { resendCooldownSeconds: Math.ceil(cooldownRemaining / 1000) }
            : {}),
        ...context,
    };
}
// A token that was minted but whose confirm email FAILED to deliver is
// dead weight: the raw link exists only inside that failed email, so
// nobody can ever claim it. Deleting the row — single-use-guarded, only
// while still unclaimed — keeps the table to genuinely deliverable
// links and keeps a later resend's fresh mint unambiguous.
export async function discardUnclaimedConfirmToken(applicationId, rawToken) {
    await db
        .delete(applicationTokenTable)
        .where(and(eq(applicationTokenTable.applicationId, applicationId), eq(applicationTokenTable.purpose, "confirm"), eq(applicationTokenTable.tokenHash, hashToken(rawToken)), isNull(applicationTokenTable.usedAt)));
}
export async function confirmApplication(token) {
    // Minted before the lookup so ok-result assembly stays trivial; if the
    // token turns out invalid, the value is simply dropped (never stored).
    const sessionToken = generateToken();
    return db.transaction(async (tx) => {
        const [linkRow] = await tx
            .select({
            token: {
                id: applicationTokenTable.id,
                purpose: applicationTokenTable.purpose,
                expiresAt: applicationTokenTable.expiresAt,
                usedAt: applicationTokenTable.usedAt,
            },
            application: {
                id: applicationTable.id,
                confirmationStatus: applicationTable.confirmationStatus,
                applicantName: applicationTable.applicantName,
                applicantPhone: applicationTable.applicantPhone,
                createdAt: applicationTable.createdAt,
            },
            candidateId: candidateTable.id,
            jobTitle: jobTable.title,
            organizationName: organizationTable.name,
        })
            .from(applicationTokenTable)
            .innerJoin(applicationTable, eq(applicationTokenTable.applicationId, applicationTable.id))
            .innerJoin(jobTable, eq(applicationTable.jobId, jobTable.id))
            .innerJoin(organizationTable, eq(jobTable.organizationId, organizationTable.id))
            .innerJoin(candidateTable, eq(applicationTable.candidateId, candidateTable.id))
            .where(eq(applicationTokenTable.tokenHash, hashToken(token)))
            .limit(1);
        // Purpose-scoped: a 'decline' token pasted into the confirm endpoint
        // (or vice versa) must not act — declining must never mint a session.
        if (!linkRow || linkRow.token.purpose !== "confirm") {
            return { state: "not_found" };
        }
        if (new Date(linkRow.token.expiresAt).getTime() <= Date.now()) {
            return { state: "expired" };
        }
        // Atomic single-use claim: `UPDATE ... WHERE used_at IS NULL` returns
        // the row only to the FIRST concurrent caller; a double-click race
        // collapses into `used` for everyone else without any extra locks.
        const usedAt = new Date().toISOString();
        const [claimed] = await tx
            .update(applicationTokenTable)
            .set({ usedAt })
            .where(and(eq(applicationTokenTable.id, linkRow.token.id), isNull(applicationTokenTable.usedAt)))
            .returning();
        if (!claimed)
            return { state: "used" };
        if (linkRow.application.confirmationStatus === "declined") {
            return { state: "declined" };
        }
        if (linkRow.application.confirmationStatus === "expired") {
            // The row was flipped to `expired` (a future sweeper, or any manual
            // state fix — nothing could set it until then): an expired
            // application must NOT confirm silently AND must not issue a
            // session — recovery goes through a newly minted link (apply
            // restart / resend), never through this stale one.
            return { state: "expired" };
        }
        if (linkRow.application.confirmationStatus === "pending") {
            // Only ever moves pending -> confirmed: an already-confirmed
            // application is left untouched.
            await tx
                .update(applicationTable)
                .set({ confirmationStatus: "confirmed", confirmedAt: usedAt })
                .where(eq(applicationTable.id, linkRow.application.id));
        }
        // Lock the candidate row so concurrent confirms and admin edits
        // serialize instead of racing on the profile fields.
        await tx
            .select({ id: candidateTable.id })
            .from(candidateTable)
            .where(eq(candidateTable.id, linkRow.candidateId))
            .limit(1)
            .for("update");
        // Verifying the email is the latest, authoritative statement about this
        // candidate, so the submitted snapshot always wins over older edits.
        await tx
            .update(candidateTable)
            .set({
            hasConfirmedApplication: true,
            name: linkRow.application.applicantName,
            phone: linkRow.application.applicantPhone,
        })
            .where(eq(candidateTable.id, linkRow.candidateId));
        await tx.insert(candidateSessionTable).values({
            candidateId: linkRow.candidateId,
            tokenHash: hashToken(sessionToken),
            expiresAt: new Date(Date.now() + CANDIDATE_SESSION_TTL_MS).toISOString(),
        });
        return {
            state: "ok",
            sessionToken,
            jobTitle: linkRow.jobTitle,
            organizationName: linkRow.organizationName,
            applicantName: linkRow.application.applicantName,
        };
    });
}
export async function viewApplication(token) {
    const sessionToken = generateToken();
    return db.transaction(async (tx) => {
        const [linkRow] = await tx
            .select({
            token: {
                id: applicationTokenTable.id,
                purpose: applicationTokenTable.purpose,
                expiresAt: applicationTokenTable.expiresAt,
            },
            application: {
                id: applicationTable.id,
                status: applicationTable.status,
                applicantName: applicationTable.applicantName,
                applicantPhone: applicationTable.applicantPhone,
                resume: applicationTable.resume,
                notes: applicationTable.notes,
            },
            candidateId: candidateTable.id,
            jobTitle: jobTable.title,
            organizationName: organizationTable.name,
        })
            .from(applicationTokenTable)
            .innerJoin(applicationTable, eq(applicationTokenTable.applicationId, applicationTable.id))
            .innerJoin(jobTable, eq(applicationTable.jobId, jobTable.id))
            .innerJoin(organizationTable, eq(jobTable.organizationId, organizationTable.id))
            .innerJoin(candidateTable, eq(applicationTable.candidateId, candidateTable.id))
            .where(eq(applicationTokenTable.tokenHash, hashToken(token)))
            .limit(1);
        if (!linkRow || linkRow.token.purpose !== "view") {
            return { state: "not_found" };
        }
        if (new Date(linkRow.token.expiresAt).getTime() <= Date.now()) {
            return { state: "expired" };
        }
        await tx.insert(candidateSessionTable).values({
            candidateId: linkRow.candidateId,
            tokenHash: hashToken(sessionToken),
            expiresAt: new Date(Date.now() + CANDIDATE_SESSION_TTL_MS).toISOString(),
        });
        return {
            state: "ok",
            sessionToken,
            application: {
                id: linkRow.application.id,
                status: linkRow.application.status,
                name: linkRow.application.applicantName,
                phone: linkRow.application.applicantPhone,
                resume: linkRow.application.resume,
                notes: linkRow.application.notes,
                jobTitle: linkRow.jobTitle,
                organizationName: linkRow.organizationName,
            },
        };
    });
}
export async function updateOwnApplication(sessionCookieToken, applicationId, input) {
    return db.transaction(async (tx) => {
        const [session] = await tx
            .select({
            id: candidateSessionTable.id,
            candidateId: candidateSessionTable.candidateId,
        })
            .from(candidateSessionTable)
            .where(and(eq(candidateSessionTable.tokenHash, hashToken(sessionCookieToken)), gt(candidateSessionTable.expiresAt, new Date().toISOString())))
            .limit(1);
        if (!session)
            return { state: "session_invalid" };
        const [application] = await tx
            .select()
            .from(applicationTable)
            .where(and(eq(applicationTable.id, applicationId), eq(applicationTable.candidateId, session.candidateId)))
            .limit(1)
            .for("update");
        if (!application)
            return { state: "forbidden" };
        const [updated] = await tx
            .update(applicationTable)
            .set({
            ...(input.name !== undefined && { applicantName: input.name }),
            ...(input.phone !== undefined && { applicantPhone: input.phone }),
            ...(input.resume !== undefined && { resume: input.resume }),
            ...(input.notes !== undefined && { notes: input.notes }),
        })
            .where(eq(applicationTable.id, applicationId))
            .returning();
        // Identity edits propagate to the base profile (guarded by the row
        // lock so a concurrent admin edit or confirm serializes).
        if (input.name !== undefined || input.phone !== undefined) {
            await tx
                .select({ id: candidateTable.id })
                .from(candidateTable)
                .where(eq(candidateTable.id, session.candidateId))
                .limit(1)
                .for("update");
            await tx
                .update(candidateTable)
                .set({
                ...(input.name !== undefined && { name: input.name }),
                ...(input.phone !== undefined && { phone: input.phone }),
            })
                .where(eq(candidateTable.id, session.candidateId));
        }
        return {
            state: "ok",
            application: {
                id: updated.id,
                status: updated.status,
                name: updated.applicantName,
                phone: updated.applicantPhone,
                resume: updated.resume,
                notes: updated.notes,
            },
        };
    });
}
export async function declineApplication(token) {
    return db.transaction(async (tx) => {
        const [linkRow] = await tx
            .select({
            token: {
                id: applicationTokenTable.id,
                purpose: applicationTokenTable.purpose,
                expiresAt: applicationTokenTable.expiresAt,
                usedAt: applicationTokenTable.usedAt,
            },
            application: {
                id: applicationTable.id,
                confirmationStatus: applicationTable.confirmationStatus,
                applicantName: applicationTable.applicantName,
            },
            candidate: {
                id: candidateTable.id,
                hasConfirmedApplication: candidateTable.hasConfirmedApplication,
            },
            jobTitle: jobTable.title,
            organizationName: organizationTable.name,
        })
            .from(applicationTokenTable)
            .innerJoin(applicationTable, eq(applicationTokenTable.applicationId, applicationTable.id))
            .innerJoin(jobTable, eq(applicationTable.jobId, jobTable.id))
            .innerJoin(organizationTable, eq(jobTable.organizationId, organizationTable.id))
            .innerJoin(candidateTable, eq(applicationTable.candidateId, candidateTable.id))
            .where(eq(applicationTokenTable.tokenHash, hashToken(token)))
            .limit(1);
        if (!linkRow || linkRow.token.purpose !== "decline") {
            return { state: "not_found" };
        }
        if (new Date(linkRow.token.expiresAt).getTime() <= Date.now()) {
            return { state: "expired" };
        }
        // Atomic single-use claim: the same double-click collapse as
        // confirmApplication — first caller proceeds, everyone else sees `used`.
        const usedAt = new Date().toISOString();
        const [claimed] = await tx
            .update(applicationTokenTable)
            .set({ usedAt })
            .where(and(eq(applicationTokenTable.id, linkRow.token.id), isNull(applicationTokenTable.usedAt)))
            .returning();
        if (!claimed)
            return { state: "used" };
        // Only ever moves `confirmed` -> `declined`; any other state is left
        // untouched (a deleted application cascades its token away, so `ok`
        // here always had a live row).
        if (linkRow.application.confirmationStatus === "confirmed") {
            await tx
                .update(applicationTable)
                .set({ confirmationStatus: "declined" })
                .where(eq(applicationTable.id, linkRow.application.id));
            // Recompute the Verified badge while holding the candidate row:
            // "Verified" means the candidate still has at least one CONFIRMED
            // application — a declined (or pending) one must not keep it lit.
            // Same confirmed-only rule as deleteApplication.
            const [candidateRow] = await tx
                .select()
                .from(candidateTable)
                .where(eq(candidateTable.id, linkRow.candidate.id))
                .limit(1)
                .for("update");
            if (candidateRow) {
                const [remaining] = await tx
                    .select({ id: applicationTable.id })
                    .from(applicationTable)
                    .where(and(eq(applicationTable.candidateId, candidateRow.id), eq(applicationTable.confirmationStatus, "confirmed")))
                    .limit(1);
                if (!remaining && candidateRow.hasConfirmedApplication) {
                    await tx
                        .update(candidateTable)
                        .set({ hasConfirmedApplication: false })
                        .where(eq(candidateTable.id, candidateRow.id));
                }
            }
        }
        return {
            state: "ok",
            jobTitle: linkRow.jobTitle,
            organizationName: linkRow.organizationName,
            applicantName: linkRow.application.applicantName,
        };
    });
}
