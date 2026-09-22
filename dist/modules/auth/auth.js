import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { magicLink } from "better-auth/plugins";
import { db } from "../../db/index.js";
import * as schema from "../../db/schema.js";
import { resend } from "../../lib/email.js";
import { getMagicLinkEmailHtml, getMagicLinkEmailText } from "../../lib/magic-link-email.js";
import { deleteMagicLinkTokens, findUserByEmail } from "./auth.service.js";
export const auth = betterAuth({
    baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
    secret: process.env.BETTER_AUTH_SECRET,
    trustedOrigins: process.env.CORS_ORIGIN ? [process.env.CORS_ORIGIN] : ["http://localhost:3000"],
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
                await deleteMagicLinkTokens(normalizedEmail, token);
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
            expiresIn: 300,
            storeToken: "hashed",
        }),
    ],
});
