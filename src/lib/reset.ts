import { env } from "./env.ts";

/** Same generic answer Pinvela always returns, whether or not the address has an account. */
export const RESET_ANSWER = {
  status: true,
  message: "If an account uses that email, a reset link is on its way.",
} as const;

export function mailConfigured(read: (key: string) => string | undefined = env): boolean {
  return Boolean(read("RESEND_API_KEY"));
}

export function publicOrigin(requestUrl?: string, read: (key: string) => string | undefined = env): string {
  const chosen = norm(read("APP_PUBLIC_URL")) ?? norm(read("BETTER_AUTH_URL")) ?? norm(read("VERCEL_PROJECT_PRODUCTION_URL"));
  if (chosen) return chosen;
  if (requestUrl) {
    try {
      const u = new URL(requestUrl);
      if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname) && !read("VERCEL")) return u.origin;
    } catch {
      /* ignore */
    }
  }
  return "http://localhost:3000";
}

function norm(raw: string | undefined): string | null {
  const v = raw?.trim();
  if (!v) return null;
  try {
    return new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`).origin;
  } catch {
    return null;
  }
}

export type ResetMail = { to: string; url: string };

/**
 * Send a password-reset email via Resend when RESEND_API_KEY is set.
 * If mail is not configured we log and still resolve — Better Auth has already
 * issued the token; the API should not leak whether the address exists.
 */
export async function sendResetEmail(mail: ResetMail, fetchImpl: typeof fetch = fetch): Promise<void> {
  const key = env("RESEND_API_KEY");
  if (!key) {
    console.warn("[hbh-auth] password reset requested, but RESEND_API_KEY is not set; no email sent.");
    return;
  }
  const from = env("MAIL_FROM") ?? "Hot Bag Hustle <noreply@localhost>";
  const res = await fetchImpl("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: mail.to,
      subject: "Reset your Hot Bag Hustle password",
      text: `Reset your password with this link (expires soon):\n\n${mail.url}\n\nIf you didn't ask for this, you can ignore this email.`,
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    console.error(`[hbh-auth] Resend failed (${res.status}): ${body}`);
  }
}
