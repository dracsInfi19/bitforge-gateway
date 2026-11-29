-- Run this once in Supabase: SQL Editor -> New query -> paste -> Run
create table if not exists public.visitors (
  id              uuid primary key,
  created_at      timestamptz not null default now(),

  -- what the visitor typed
  name            text not null,
  email           text not null,
  category        text not null,
  consent         boolean not null default false,

  -- read by your server from the request
  ip              text,
  ip_country      text,
  ip_region       text,
  ip_city         text,
  ip_latitude     double precision,
  ip_longitude    double precision,
  ip_timezone     text,
  user_agent      text,
  accept_language text,

  -- from the visitor's browser (location only if they allowed it)
  gps_lat         double precision,
  gps_lng         double precision,
  gps_accuracy_m  integer,
  page            text,
  referrer        text,
  device          jsonb
);

create index if not exists visitors_created_idx on public.visitors (created_at desc);
create index if not exists visitors_email_idx   on public.visitors (lower(email));

-- Lock the table: the public (anon) key can't read or write it.
-- Only your server function, using the service key, can.
alter table public.visitors enable row level security;

-- ---------------------------------------------------------------
-- Optional: records every admin / developer sign-in attempt (successful or not)
create table if not exists public.staff_logins (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  user_id     text,
  role        text,
  success     boolean not null,
  ip          text,
  user_agent  text
);
create index if not exists staff_logins_created_idx on public.staff_logins (created_at desc);
alter table public.staff_logins enable row level security;
