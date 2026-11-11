/** Read an env var, treating empty/whitespace as unset. Same helper Pinvela uses. */
export function env(key: string): string | undefined {
  const value = process.env[key]?.trim();
  return value ? value : undefined;
}

export function isProduction(): boolean {
  return Boolean(process.env.VERCEL || process.env.VERCEL_ENV || process.env.NODE_ENV === "production");
}

export function googleConfigured(read: (key: string) => string | undefined = env): boolean {
  return Boolean(read("GOOGLE_CLIENT_ID") && read("GOOGLE_CLIENT_SECRET"));
}
