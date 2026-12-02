import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { magicLink } from "better-auth/plugins";
import { db } from "../../db/index.js";
import * as schema from "../../db/schema.js";
import { resend } from "../../lib/email.js";
import { frontendOrigins, frontendUrl } from "../../lib/frontend.js";
import { getMagicLinkEmailHtml, getMagicLinkEmailText } from "../../lib/magic-link-email.js";
import { deleteMagicLinkTokens, findUserByEmail } from "./auth.service.js";
// The browser never talks to this API directly: the frontend proxies /api/*
// through its own origin (HireFlow next.config.mjs), so every response that
// sets a cookie is first-party. That is why the session cookie can stay
// SameSite=Lax — and why it must. Previous attempts used SameSite=None +
// cross-site XHR, which browsers either withhold or drop entirely (Safari ITP,
// Chrome third-party-cookie blocking, and *.workers.dev being on the public
// suffix list so a cookie can never be shared with it).
//
// On Cloudflare Workers we can't always trust process.env to be populated at
// module-evaluation time (vars/secrets arrive through the binding), so treat
// the Workers runtime itself as "production-ish": only fall back to Lax when
// BETTER_AUTH_URL is explicitly an http:// URL (i.e. local wrangler dev).
const isCloudflareWorkers = globalThis.navigator?.userAgent === "Cloudflare-Workers";
const servedOverHttps = isCloudflareWorkers
    ? !(process.env.BETTER_AUTH_URL ?? "").startsWith("http://")
    : (process.env.BETTER_AUTH_URL ?? "").startsWith("https://");
// Frontend origins allowed to make credentialed requests. Supports a
// comma-separated list in CORS_ORIGIN so a single deploy can serve more than
// one frontend (e.g. preview + prod) without code changes.
const trustedFrontendOrigins = frontendOrigins;
export const auth = betterAuth({
    baseURL: process.env.BETTER_AUTH_URL || undefined,
    secret: process.env.BETTER_AUTH_SECRET,
    trustedOrigins: trustedFrontendOrigins,
    advanced: {
        // Force the __Secure- prefix + Secure flag whenever we are serving over
        // https, even if better-auth's own env detection disagrees (which is
        // what made prod cookies come back as non-secure `better-auth.*`).
        useSecureCookies: servedOverHttps,
        defaultCookieAttributes: {
            // First-party by construction now (same-origin proxy) — see the block
            // above. None here only invited browsers to classify a perfectly valid
            // session as a third-party cookie.
            sameSite: "lax",
        },
        // Cloudflare sets cf-connecting-ip on every request. Without a resolvable
        // client IP, Better Auth collapses rate limiting into ONE shared bucket
        // for all visitors — the login route then starts429ing everyone at once.
        // x-forwarded-for is the fallback for a future Node/Render deploy.
        ipAddress: {
            ipAddressHeaders: ["cf-connecting-ip", "x-forwarded-for"],
        },
    },
    session: {
        expiresIn: 60 * 60 * 24 * 7,
        updateAge: 60 * 60 * 24,
    },
    database: drizzleAdapter(db, {
        provider: "pg",
        schema: {
            user: schema.userTable,
            session: schema.session,
            account: schema.account,
            verification: schema.verification,
        },
    }),
    databaseHooks: {
        user: {
            create: {
                before: async (user) => {
                    const name = user.name?.trim() ?? "";
                    const email = user.email?.trim().toLowerCase() ?? "";
                    if (name.length < 1 || name.length > 150) {
                        throw new APIError("BAD_REQUEST", {
                            message: "Name must be between 1 and 150 characters.",
                        });
                    }
                    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
                    if (!email || !emailRegex.test(email)) {
                        throw new APIError("BAD_REQUEST", {
                            message: "Invalid email address.",
                        });
                    }
                    return { data: { ...user, name, email } };
                },
            },
        },
    },
    plugins: [
        magicLink({
            sendMagicLink: async ({ email, url, token, metadata }) => {
                const normalizedEmail = email.trim().toLowerCase();
                // Email providers (Resend/SES) wrap links in click-tracking URLs
                // (awstrack.me) whose scanners prefetch the destination and consume
                // better-auth's single-use token before the user clicks. Route the
                // email link through the frontend's /auth/verify page, which only
                // performs the verify call from JavaScript (a prefetcher or link
                // scanner does not run it), so the token is never burnt by a bot.
                //
                // The page MUST exist on the frontend — if it does not, every link in
                // every email 404s, which is exactly what happened before.
                const parsed = new URL(url);
                const linkUrl = new URL("/auth/verify", frontendUrl);
                linkUrl.searchParams.set("token", parsed.searchParams.get("token") ?? token);
                const cb = parsed.searchParams.get("callbackURL");
                const ecb = parsed.searchParams.get("errorCallbackURL");
                if (cb)
                    linkUrl.searchParams.set("callbackURL", cb);
                if (ecb)
                    linkUrl.searchParams.set("errorCallbackURL", ecb);
                url = linkUrl.toString();
                const intent = metadata?.intent;
                const existingUser = await findUserByEmail(normalizedEmail);
                if (intent === "signup" && existingUser) {
                    throw new APIError("CONFLICT", {
                        message: "An account with this email already exists. Please login instead.",
                    });
                }
                if (intent === "login" && !existingUser) {
                    throw new APIError("UNAUTHORIZED", {
                        message: "No account found with this email. Please register first.",
                    });
                }
                // NOTE: do not delete sibling magic-link tokens here. Doing so risks
                // removing the just-created token if the identifier comparison ever
                // disagrees with better-auth's hasher (which made links INVALID_TOKEN
                // in production). Expired rows are cleaned up on consume anyway.
                // await deleteMagicLinkTokens(normalizedEmail, token)
                if (!resend) {
                    throw new APIError("INTERNAL_SERVER_ERROR", {
                        message: "Email service is not configured.",
                    });
                }
                const from = process.env.MAGIC_LINK_FROM ?? "HireFlow <onboarding@resend.dev>";
                const { error } = await resend.emails.send({
                    from,
                    to: [normalizedEmail],
                    subject: "Sign in to HireFlow",
                    html: getMagicLinkEmailHtml(url),
                    text: getMagicLinkEmailText(url),
                });
                if (error) {
                    throw new APIError("INTERNAL_SERVER_ERROR", {
                        message: "Failed to send magic link email.",
                    });
                }
            },
            expiresIn: 900,
            storeToken: "hashed",
        }),
    ],
});
