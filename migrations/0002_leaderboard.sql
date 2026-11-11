-- Per-user Hot Bag Hustle stats. One row per signed-in player.
-- user_id is TEXT to match Better Auth's "user"."id".
-- Public leaderboard queries must never select email.

create table if not exists leaderboard (
  user_id text primary key references "user" ("id") on delete cascade,
  display_name text not null,
  total_wealth double precision not null default 0,
  total_cash_earned double precision not null default 0,
  miles_driven double precision not null default 0,
  drivers_count integer not null default 0,
  cars_count integer not null default 0,
  current_rate double precision not null default 0,
  missions_completed integer not null default 0,
  updated_at timestamptz not null default now()
);

create index if not exists leaderboard_total_wealth_idx
  on leaderboard (total_wealth desc, updated_at asc, user_id asc);
create index if not exists leaderboard_total_cash_earned_idx
  on leaderboard (total_cash_earned desc, updated_at asc, user_id asc);
create index if not exists leaderboard_miles_driven_idx
  on leaderboard (miles_driven desc, updated_at asc, user_id asc);
create index if not exists leaderboard_drivers_count_idx
  on leaderboard (drivers_count desc, updated_at asc, user_id asc);
create index if not exists leaderboard_cars_count_idx
  on leaderboard (cars_count desc, updated_at asc, user_id asc);
create index if not exists leaderboard_current_rate_idx
  on leaderboard (current_rate desc, updated_at asc, user_id asc);
create index if not exists leaderboard_missions_completed_idx
  on leaderboard (missions_completed desc, updated_at asc, user_id asc);
