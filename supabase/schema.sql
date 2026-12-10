-- ─────────────────────────────────────────────────────────────
-- test-platform: Supabase schema.
-- Paste the whole file into Supabase → SQL Editor → Run.
-- Idempotent: safe to run again after edits (no data is dropped).
--
-- Timestamps that come from the app (due, last_at, updated_at,
-- started_at, ...) are epoch milliseconds (bigint), exactly as in
-- src/types.ts. synced_at / created_at are server time and are used
-- only as cursors for incremental pulls.
-- ─────────────────────────────────────────────────────────────

-- ── profiles ─────────────────────────────────────────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  settings jsonb,
  settings_updated_at bigint not null default 0,
  -- epoch ms of the last "reset progress"; rows older than this are ignored
  progress_reset_at bigint not null default 0,
  created_at timestamptz not null default now()
);

alter table public.profiles add column if not exists progress_reset_at bigint not null default 0;

-- Create a profile row for every new user (display name from sign-up metadata).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, nullif(new.raw_user_meta_data ->> 'display_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill users that signed up before this script was run.
insert into public.profiles (id, display_name)
select u.id, nullif(u.raw_user_meta_data ->> 'display_name', '')
from auth.users u
on conflict (id) do nothing;

-- ── card_states (spaced-repetition state per item) ───────────
create table if not exists public.card_states (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  item_id text not null,
  set_id text not null,
  box int not null default 0,
  due bigint not null default 0,
  seen int not null default 0,
  correct int not null default 0,
  wrong int not null default 0,
  last_at bigint not null default 0,
  updated_at bigint not null default 0,
  synced_at timestamptz not null default now(),
  primary key (user_id, item_id)
);

alter table public.card_states add column if not exists synced_at timestamptz not null default now();
-- ⭐ "difficult / important" mark (migration 002)
alter table public.card_states add column if not exists starred boolean not null default false;
create index if not exists card_states_user_synced_idx on public.card_states (user_id, synced_at);

-- ── attempts (finished sessions, append-only) ────────────────
create table if not exists public.attempts (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  mode text not null,
  set_id text,
  started_at bigint not null,
  finished_at bigint not null,
  total int not null default 0,
  correct int not null default 0,
  score real not null default 0,
  duration_sec int not null default 0,
  answers jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- per-session options shown on the result page (migration 002)
alter table public.attempts add column if not exists config jsonb;

create index if not exists attempts_user_started_idx on public.attempts (user_id, started_at);
create index if not exists attempts_user_created_idx on public.attempts (user_id, created_at);

-- ── Row Level Security: everyone sees only their own rows ────
alter table public.profiles enable row level security;
alter table public.card_states enable row level security;
alter table public.attempts enable row level security;

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles
  for all to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "own cards" on public.card_states;
create policy "own cards" on public.card_states
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "own attempts" on public.attempts;
create policy "own attempts" on public.attempts
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Explicit grants (new projects may not expose tables to the API by default).
revoke all on public.profiles, public.card_states, public.attempts from anon;
grant select, insert, update, delete on public.profiles, public.card_states, public.attempts to authenticated;

-- ── RPC: upsert_cards ────────────────────────────────────────
-- cards: JSON array of CardState objects (camelCase, as in src/types.ts).
-- A row is only overwritten by a strictly newer updatedAt, so a stale
-- device never overwrites newer progress. Cards older than the last
-- "reset progress" are ignored. "starred" absent from a card (older app
-- versions) keeps the stored value. Returns the number of rows written.
create or replace function public.upsert_cards(cards jsonb)
returns integer
language sql
security invoker
set search_path = ''
as $$
  with incoming as (
    select distinct on (x."itemId")
      x."itemId" as item_id,
      coalesce(x."setId", '') as set_id,
      round(coalesce(x.box, 0))::int as box,
      round(coalesce(x.due, 0))::bigint as due,
      round(coalesce(x.seen, 0))::int as seen,
      round(coalesce(x.correct, 0))::int as correct,
      round(coalesce(x.wrong, 0))::int as wrong,
      round(coalesce(x."lastAt", 0))::bigint as last_at,
      round(coalesce(x."updatedAt", 0))::bigint as updated_at,
      x.starred as starred
    from jsonb_to_recordset(coalesce(upsert_cards.cards, '[]'::jsonb)) as x (
      "itemId" text, "setId" text, box numeric, due numeric, seen numeric,
      correct numeric, wrong numeric, "lastAt" numeric, "updatedAt" numeric, starred boolean
    )
    where x."itemId" is not null
    order by x."itemId", x."updatedAt" desc
  ),
  written as (
    insert into public.card_states as c
      (user_id, item_id, set_id, box, due, seen, correct, wrong, last_at, updated_at, starred, synced_at)
    select auth.uid(), i.item_id, i.set_id, i.box, i.due, i.seen, i.correct, i.wrong, i.last_at, i.updated_at,
      coalesce(i.starred,
        (select s.starred from public.card_states s where s.user_id = auth.uid() and s.item_id = i.item_id),
        false),
      now()
    from incoming i
    where i.updated_at > coalesce(
      (select p.progress_reset_at from public.profiles p where p.id = auth.uid()), 0)
    on conflict (user_id, item_id) do update set
      set_id = excluded.set_id,
      box = excluded.box,
      due = excluded.due,
      seen = excluded.seen,
      correct = excluded.correct,
      wrong = excluded.wrong,
      last_at = excluded.last_at,
      updated_at = excluded.updated_at,
      starred = excluded.starred,
      synced_at = now()
    where c.updated_at < excluded.updated_at
    returning 1
  )
  select count(*)::int from written;
$$;

-- ── RPC: insert_attempts ─────────────────────────────────────
-- items: JSON array of Attempt objects (camelCase). Duplicates (same id)
-- are ignored; attempts started before the last reset are ignored.
create or replace function public.insert_attempts(items jsonb)
returns integer
language sql
security invoker
set search_path = ''
as $$
  with written as (
    insert into public.attempts
      (id, user_id, mode, set_id, started_at, finished_at, total, correct, score, duration_sec, answers, config)
    select
      x.id, auth.uid(), x.mode, x."setId",
      round(x."startedAt")::bigint,
      round(coalesce(x."finishedAt", x."startedAt"))::bigint,
      round(coalesce(x.total, 0))::int,
      round(coalesce(x.correct, 0))::int,
      coalesce(x.score, 0)::real,
      round(coalesce(x."durationSec", 0))::int,
      coalesce(x.answers, '[]'::jsonb),
      x.config
    from jsonb_to_recordset(coalesce(insert_attempts.items, '[]'::jsonb)) as x (
      id uuid, mode text, "setId" text, "startedAt" numeric, "finishedAt" numeric,
      total numeric, correct numeric, score numeric, "durationSec" numeric, answers jsonb, config jsonb
    )
    where x.id is not null and x.mode is not null and x."startedAt" is not null
      and x."startedAt" > coalesce(
        (select p.progress_reset_at from public.profiles p where p.id = auth.uid()), 0)
    on conflict (id) do nothing
    returning 1
  )
  select count(*)::int from written;
$$;

-- ── RPC: save_settings ───────────────────────────────────────
-- Last-write-wins by p_updated_at (epoch ms).
create or replace function public.save_settings(p_settings jsonb, p_updated_at bigint)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.profiles as p (id, settings, settings_updated_at, display_name)
  values (auth.uid(), p_settings, p_updated_at, nullif(p_settings ->> 'displayName', ''))
  on conflict (id) do update set
    settings = excluded.settings,
    settings_updated_at = excluded.settings_updated_at,
    display_name = coalesce(excluded.display_name, p.display_name)
  where p.settings_updated_at < excluded.settings_updated_at;
$$;

-- ── RPC: reset_progress ──────────────────────────────────────
-- Deletes the caller's cards/attempts not newer than p_before (epoch ms)
-- and remembers the reset so other devices drop their old copies too.
create or replace function public.reset_progress(p_before bigint)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.profiles as p (id, progress_reset_at)
  values (auth.uid(), p_before)
  on conflict (id) do update set
    progress_reset_at = greatest(p.progress_reset_at, excluded.progress_reset_at);

  delete from public.card_states c where c.user_id = auth.uid() and c.updated_at <= p_before;
  delete from public.attempts a where a.user_id = auth.uid() and a.started_at <= p_before;
end;
$$;

revoke execute on function public.upsert_cards(jsonb) from public, anon;
revoke execute on function public.insert_attempts(jsonb) from public, anon;
revoke execute on function public.save_settings(jsonb, bigint) from public, anon;
revoke execute on function public.reset_progress(bigint) from public, anon;
grant execute on function public.upsert_cards(jsonb) to authenticated;
grant execute on function public.insert_attempts(jsonb) to authenticated;
grant execute on function public.save_settings(jsonb, bigint) to authenticated;
grant execute on function public.reset_progress(bigint) to authenticated;
