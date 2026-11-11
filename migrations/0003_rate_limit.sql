-- Better Auth rate-limit storage (camelCase, quoted) so sign-in / sign-up
-- limits hold across serverless instances. Matches Pinvela's 0012_security_hardening.sql.
create table if not exists "rateLimit" (
  "id" text not null primary key,
  "key" text not null unique,
  "count" integer not null,
  "lastRequest" bigint not null
);

-- App-level limiter for /api/stats (and any other non-Better-Auth endpoints).
create table if not exists api_rate_limit (
  key text primary key,
  window_start timestamptz not null,
  count integer not null default 0
);

-- Per-account sign-in lockout, keyed by a salted hash of the lower-cased email
-- (never the address itself). Rows expire on their own (checked by time).
create table if not exists login_failures (
  key text primary key,
  failures integer not null default 0,
  first_at timestamptz not null default now(),
  locked_until timestamptz
);
create index if not exists login_failures_first on login_failures (first_at);
