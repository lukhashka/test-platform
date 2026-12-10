-- ─────────────────────────────────────────────────────────────
-- Migration 002: ⭐ starred questions + per-session options on attempts.
-- Run once in Supabase → SQL Editor (idempotent: safe to run again).
-- supabase/schema.sql already contains the same changes for new projects.
--
-- The app works before this runs: pulls retry without the new columns,
-- and the old RPCs simply ignore the new JSON keys (stars / session
-- options then stay on the device until this migration is applied).
-- ─────────────────────────────────────────────────────────────

begin;

alter table public.card_states add column if not exists starred boolean not null default false;
alter table public.attempts add column if not exists config jsonb;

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

revoke execute on function public.upsert_cards(jsonb) from public, anon;
revoke execute on function public.insert_attempts(jsonb) from public, anon;
grant execute on function public.upsert_cards(jsonb) to authenticated;
grant execute on function public.insert_attempts(jsonb) to authenticated;

commit;

-- PostgREST caches the schema; make the new columns visible to the API now.
notify pgrst, 'reload schema';
