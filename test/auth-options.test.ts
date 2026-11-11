import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { googleConfigured } from "../src/lib/env.ts";
import { publicOrigin, RESET_ANSWER, mailConfigured } from "../src/lib/reset.ts";

describe("googleConfigured", () => {
  it("is off unless both Google env vars are present (empty counts as missing)", () => {
    assert.equal(googleConfigured(() => undefined), false);
    assert.equal(googleConfigured((k) => (k === "GOOGLE_CLIENT_ID" ? "id" : undefined)), false);
    assert.equal(
      googleConfigured((k) => (k === "GOOGLE_CLIENT_ID" ? "id" : k === "GOOGLE_CLIENT_SECRET" ? "secret" : undefined)),
      true,
    );
  });
});

describe("password reset helpers", () => {
  it("returns the same generic answer Pinvela uses", () => {
    assert.equal(RESET_ANSWER.status, true);
    assert.match(RESET_ANSWER.message, /If an account uses that email/);
  });

  it("prefers APP_PUBLIC_URL, then BETTER_AUTH_URL, and allows localhost only off Vercel", () => {
    const read = (map: Record<string, string | undefined>) => (k: string) => map[k];
    assert.equal(publicOrigin(undefined, read({ APP_PUBLIC_URL: "https://hot-bag-hustle-buffalo.vercel.app" })), "https://hot-bag-hustle-buffalo.vercel.app");
    assert.equal(publicOrigin(undefined, read({ BETTER_AUTH_URL: "https://example.com/" })), "https://example.com");
    assert.equal(publicOrigin("http://localhost:3000/reset", read({})), "http://localhost:3000");
    assert.equal(publicOrigin("https://evil.example/reset", read({ VERCEL: "1" })), "http://localhost:3000");
    assert.equal(mailConfigured(() => undefined), false);
    assert.equal(mailConfigured((k) => (k === "RESEND_API_KEY" ? "re_test" : undefined)), true);
  });
});
