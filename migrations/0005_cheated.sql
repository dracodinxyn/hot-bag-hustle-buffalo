-- Sticky per-player cheat flag on the live leaderboard row.
-- Once true it stays true (the client cannot clear it). The lazy snapshot
-- rebuild excludes cheated players, so they never receive a rank.
--
-- Apply this on Neon before or with the next deploy. Do not run it against
-- the live database until that deploy is intentionally shipping.

alter table leaderboard
  add column if not exists cheated boolean not null default false;
