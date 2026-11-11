-- Lazy leaderboard snapshot + submission bookkeeping.
--
-- leaderboard            = live rows, written by POST /api/scores (never ranked on write)
-- leaderboard_snapshot   = frozen, pre-ranked copy served by GET /api/leaderboard
-- leaderboard_snapshot_meta (single row) = computed_at + a refresh lock
--
-- The snapshot is rebuilt only when someone views the board AND it is older
-- than the TTL (5 min). Rebuild is claimed with a conditional UPDATE on the
-- meta row so exactly one request recomputes; everyone else keeps serving the
-- previous snapshot (MVCC keeps it readable during the rebuild transaction).

alter table leaderboard add column if not exists play_time_seconds double precision not null default 0;
alter table leaderboard add column if not exists submits_count integer not null default 0;
alter table leaderboard add column if not exists last_reset_at timestamptz;

create table if not exists leaderboard_snapshot_meta (
  id smallint primary key check (id = 1),
  computed_at timestamptz,
  total_players integer not null default 0,
  generation bigint not null default 0,
  refresh_lock_until timestamptz
);
insert into leaderboard_snapshot_meta (id) values (1) on conflict (id) do nothing;

create table if not exists leaderboard_snapshot (
  user_id text primary key,
  display_name text not null,
  total_wealth double precision not null,
  total_cash_earned double precision not null,
  miles_driven double precision not null,
  drivers_count integer not null,
  cars_count integer not null,
  current_rate double precision not null,
  missions_completed integer not null,
  updated_at timestamptz not null,
  rank_total_wealth integer not null,
  rank_total_cash_earned integer not null,
  rank_miles_driven integer not null,
  rank_drivers_count integer not null,
  rank_cars_count integer not null,
  rank_current_rate integer not null,
  rank_missions_completed integer not null
);

create index if not exists leaderboard_snapshot_rank_total_wealth_idx on leaderboard_snapshot (rank_total_wealth);
create index if not exists leaderboard_snapshot_rank_total_cash_earned_idx on leaderboard_snapshot (rank_total_cash_earned);
create index if not exists leaderboard_snapshot_rank_miles_driven_idx on leaderboard_snapshot (rank_miles_driven);
create index if not exists leaderboard_snapshot_rank_drivers_count_idx on leaderboard_snapshot (rank_drivers_count);
create index if not exists leaderboard_snapshot_rank_cars_count_idx on leaderboard_snapshot (rank_cars_count);
create index if not exists leaderboard_snapshot_rank_current_rate_idx on leaderboard_snapshot (rank_current_rate);
create index if not exists leaderboard_snapshot_rank_missions_completed_idx on leaderboard_snapshot (rank_missions_completed);
