import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveTrustedOrigins } from "../src/lib/auth.ts";

describe("resolveTrustedOrigins", () => {
  const read = (map: Record<string, string | undefined>) => (k: string) => map[k];

  it("always includes local dev origins", () => {
    const origins = resolveTrustedOrigins(read({}));
    assert.ok(origins.includes("http://localhost:3000"));
    assert.ok(origins.includes("http://127.0.0.1:8080"));
  });

  it("trusts BETTER_AUTH_URL / APP_PUBLIC_URL and AUTH_EXTRA_HOSTS", () => {
    const origins = resolveTrustedOrigins(read({
      BETTER_AUTH_URL: "https://hot-bag-hustle-buffalo.vercel.app",
      AUTH_EXTRA_HOSTS: "example.com, Other.Example",
    }));
    assert.ok(origins.includes("https://hot-bag-hustle-buffalo.vercel.app"));
    assert.ok(origins.includes("https://example.com"));
    assert.ok(origins.includes("https://other.example"));
  });

  it("trusts this Vercel deployment host and branch alias, even when BETTER_AUTH_URL is production", () => {
    const origins = resolveTrustedOrigins(read({
      BETTER_AUTH_URL: "https://hot-bag-hustle-buffalo.vercel.app",
      VERCEL_URL: "hot-bag-hustle-buffalo-orb3h2w0a-sirkunselman-4087.vercel.app",
      VERCEL_BRANCH_URL: "https://hot-bag-hustle-buffalo-git-main-sirkunselman-4087.vercel.app",
    }));
    assert.ok(origins.includes("https://hot-bag-hustle-buffalo.vercel.app"));
    assert.ok(
      origins.includes("https://hot-bag-hustle-buffalo-orb3h2w0a-sirkunselman-4087.vercel.app"),
      "VERCEL_URL must be trusted so preview browsers do not get INVALID_ORIGIN",
    );
    assert.ok(
      origins.includes("https://hot-bag-hustle-buffalo-git-main-sirkunselman-4087.vercel.app"),
      "VERCEL_BRANCH_URL (with or without a scheme) must be trusted",
    );
  });

  it("does not invent a vercel origin when those env vars are unset", () => {
    const origins = resolveTrustedOrigins(read({
      BETTER_AUTH_URL: "https://hot-bag-hustle-buffalo.vercel.app",
    }));
    assert.equal(origins.filter((o) => o.includes("orb3h2w0a")).length, 0);
  });
});
