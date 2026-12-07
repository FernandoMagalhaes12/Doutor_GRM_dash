import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer } from "better-auth/plugins";
import { db } from "./database";

export const ALLOWED_EMAIL = "c0719820@vale.com";
export const auth = betterAuth({
  basePath: "/api/auth",
  baseURL: process.env.WEBSITE_URL,
  database: drizzleAdapter(db, { provider: "sqlite" }),
  secret: process.env.BETTER_AUTH_SECRET,
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 12,
  },
  session: { expiresIn: 60 * 60 * 8, updateAge: 60 * 60 },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 30,
    customRules: { "/sign-in/email": { window: 60, max: 5 } },
  },
  advanced: {
    defaultCookieAttributes: { sameSite: "none", secure: true, httpOnly: true },
  },
  trustedOrigins: [
    process.env.WEBSITE_URL ? new URL(process.env.WEBSITE_URL).origin : "",
    process.env.AUTH_PREVIEW_ORIGIN ? new URL(process.env.AUTH_PREVIEW_ORIGIN).origin : "",
    ...(process.env.NODE_ENV !== "production" ? ["http://localhost:4200"] : []),
  ].filter(Boolean),
  plugins: [bearer()],
});
