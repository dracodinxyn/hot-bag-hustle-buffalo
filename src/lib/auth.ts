/**
 * Better Auth server config for Hot Bag Hustle.
 *
 * Pinvela-consistent: email/password always on, Google social provider only when
 * GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET are set, Neon Pool when DATABASE_URL
 * is set, hashed passwords handled by Better Auth, database-backed rate limits
 * on serverless, __Host- cookies in production.
 *
 * Never import this from client code.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { randomBytes } from "node:crypto";
import { betterAuth } from "better-auth";
import { Pool as NeonPool, neonConfig } from "@neondatabase/serverless";
import { env, googleConfigured, isProduction } from "./env.ts";
import { captchaEnabled } from "./captcha.ts";
import { mailConfigured, sendResetEmail } from "./reset.ts";
import { isNeonWebSocketUrl } from "./sql.ts";

const SESSION_TOKEN_COOKIE = "__Host-hbh-auth.session_token";

function previewAuthSecret(): string {
  const globalAuthRef = globalThis as typeof globalThis & { __hbhAuthSecret__?: string };
  if (globalAuthRef.__hbhAuthSecret__) return globalAuthRef.__hbhAuthSecret__;
  if (isProduction()) {
    throw new Error("BETTER_AUTH_SECRET is not set. Set a stable 32+ byte secret in the deployment env.");
  }
  const file = join(process.cwd(), ".data", "auth-secret");
  let secret = "";
  try {
    secret = readFileSync(file, "utf8").trim();
  } catch {
    /* first run */
  }
  if (secret.length < 32) {
    secret = randomBytes(32).toString("hex");
    try {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, secret, { mode: 0o600 });
    } catch {
      /* read-only FS: fall back to a per-process secret */
    }
  }
  globalAuthRef.__hbhAuthSecret__ = secret;
  return secret;
}

export function passwordResetConfigured(read: (key: string) => string | undefined = env): boolean {
  return mailConfigured(read);
}

function localOrigins(): string[] {
  return [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:8080",
    "http://127.0.0.1:8080",
  ];
}

function extraPublicHosts(read: (key: string) => string | undefined = env): string[] {
  return (read("AUTH_EXTRA_HOSTS") ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
}

function resolveBaseURL(read: (key: string) => string | undefined = env): string | undefined {
  return read("BETTER_AUTH_URL") ?? read("APP_PUBLIC_URL") ?? (read("VERCEL_PROJECT_PRODUCTION_URL")
    ? `https://${read("VERCEL_PROJECT_PRODUCTION_URL")}`
    : undefined);
}

/**
 * Origins Better Auth will accept on /api/auth/*.
 * Includes this Vercel deployment's own host so preview URLs (which change
 * every deploy) are trusted even when BETTER_AUTH_URL is the production origin.
 */
export function resolveTrustedOrigins(read: (key: string) => string | undefined = env): string[] {
  const explicitBaseURL = resolveBaseURL(read);
  const extraHosts = extraPublicHosts(read);
  const vercelHosts = [read("VERCEL_URL"), read("VERCEL_BRANCH_URL")]
    .filter((h): h is string => Boolean(h))
    .map((h) => `https://${h.replace(/^https?:\/\//, "")}`);
  return [
    ...(explicitBaseURL ? [explicitBaseURL] : []),
    ...extraHosts.map((h) => `https://${h}`),
    ...vercelHosts,
    ...localOrigins(),
  ];
}

export type AuthOptionsPublic = {
  emailPassword: true;
  google: boolean;
  captcha: { enabled: boolean; siteKey: string | null };
  passwordReset: boolean;
};

export function publicAuthOptions(): AuthOptionsPublic {
  const siteKey = (env("TURNSTILE_SITE_KEY") || env("VITE_TURNSTILE_SITE_KEY") || null) as string | null;
  return {
    emailPassword: true,
    google: googleConfigured(),
    captcha: { enabled: captchaEnabled(), siteKey: captchaEnabled() ? siteKey : null },
    passwordReset: passwordResetConfigured(),
  };
}

const globalAuth = globalThis as typeof globalThis & { __hbhAuth__?: HbhAuth };

/**
 * Lazy singleton so unit tests can import sibling modules without needing
 * DATABASE_URL. API routes call getAuth() on each request.
 */
export function getAuth(): HbhAuth {
  if (globalAuth.__hbhAuth__) return globalAuth.__hbhAuth__;
  const auth = createAuth();
  globalAuth.__hbhAuth__ = auth;
  return auth;
}

export type HbhAuth = ReturnType<typeof createAuth>;

/**
 * Build the Better Auth instance. `opts.database` lets tests inject an
 * in-memory adapter; production always uses the Neon pool from DATABASE_URL.
 */
export function createAuth(opts: { database?: unknown } = {}) {
  let database: NeonPool;
  if (opts.database) {
    database = opts.database as NeonPool;
  } else {
    const databaseUrl = env("DATABASE_URL");
    if (!databaseUrl) {
      throw new Error("DATABASE_URL is not set. The auth server cannot start without Postgres.");
    }
    if (isNeonWebSocketUrl(databaseUrl) && !neonConfig.webSocketConstructor && typeof globalThis.WebSocket === "function") {
      neonConfig.webSocketConstructor = globalThis.WebSocket;
    }
    database = new NeonPool({ connectionString: databaseUrl });
  }

  const googleClientId = env("GOOGLE_CLIENT_ID");
  const googleClientSecret = env("GOOGLE_CLIENT_SECRET");
  const googleOn = Boolean(googleClientId && googleClientSecret);

  const explicitBaseURL = resolveBaseURL();
  const trustedOrigins = resolveTrustedOrigins();

  return betterAuth({
    baseURL: explicitBaseURL ?? "http://localhost:3000",
    secret: env("BETTER_AUTH_SECRET") ?? previewAuthSecret(),
    database,
    trustedOrigins,

    account: {
      encryptOAuthTokens: true,
      accountLinking: {
        enabled: true,
        trustedProviders: ["google"],
        // Prevents pre-hijacking: a password account registered with someone
        // else's email must be verified before a later Google sign-in can link.
        requireLocalEmailVerified: true,
      },
    },

    session: { cookieCache: { enabled: true, maxAge: 300 } },

    rateLimit: {
      enabled: env("AUTH_RATE_LIMIT") ? env("AUTH_RATE_LIMIT") === "on" : isProduction(),
      storage: "database",
      window: 60,
      max: 120,
      customRules: {
        "/get-session": false,
        "/sign-up/email": { window: 600, max: 20 },
        "/sign-in/email": { window: 300, max: 40 },
        "/forget-password": { window: 3600, max: 10 },
        "/request-password-reset": { window: 3600, max: 10 },
        "/reset-password": { window: 600, max: 20 },
      },
    },

    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      async sendResetPassword({ user, url }) {
        await sendResetEmail({ to: user.email, url });
      },
    },

    ...(googleOn
      ? {
          socialProviders: {
            google: {
              clientId: googleClientId as string,
              clientSecret: googleClientSecret as string,
              prompt: "select_account" as const,
            },
          },
        }
      : {}),

    advanced: {
      ipAddress: { ipAddressHeaders: ["x-vercel-forwarded-for", "x-forwarded-for", "x-real-ip"] },
      useSecureCookies: false,
      defaultCookieAttributes: { secure: true, sameSite: "lax", path: "/" },
      cookies: {
        session_token: { name: SESSION_TOKEN_COOKIE },
        session_data: { name: "__Host-hbh-auth.session_data" },
        account_data: { name: "__Host-hbh-auth.account_data" },
        dont_remember: { name: "__Host-hbh-auth.dont_remember" },
      },
    },
  });
}

export { SESSION_TOKEN_COOKIE, googleConfigured };
