-- brb.exe: away messages, auto-reply, the away-message archive and an anonymous counter.
-- Run in the Supabase SQL Editor after 01–16. Safe to run more than once.

-- ── Away messages ──────────────────────────────────────────────────────────────────────────────
-- One row per person: their current away message. Friends can read it while it's active.
create table if not exists public.elsewhere_away_messages (
  user_id uuid primary key references auth.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 280),
  style jsonb not null default '{}'::jsonb check (jsonb_typeof(style) = 'object' and pg_column_size(style) <= 2048),
  auto_reply boolean not null default false,
  is_active boolean not null default true,
  away_since timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.elsewhere_away_messages enable row level security;
revoke all on public.elsewhere_away_messages from anon;
grant select, insert, update, delete on public.elsewhere_away_messages to authenticated;

-- True when the signed-in person is an accepted friend of owner (same check as 04_live_presence.sql),
-- and neither has blocked the other.
create or replace function public.elsewhere_away_visible(owner uuid)
returns boolean
language plpgsql
stable
security definer
set search_path to ''
as $$
declare me uuid := auth.uid();
begin
  if me is null or owner is null or me = owner then return false; end if;
  if elsewhere_internal.blocked(me, owner) then return false; end if;
  return exists (
    select 1 from public.elsewhere_friendships f
    where f.accepted_at is not null and f.user_a = least(me, owner) and f.user_b = greatest(me, owner)
  );
end;
$$;
revoke all on function public.elsewhere_away_visible(uuid) from public, anon;
grant execute on function public.elsewhere_away_visible(uuid) to authenticated;

drop policy if exists "away_owner_all" on public.elsewhere_away_messages;
create policy "away_owner_all" on public.elsewhere_away_messages for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "away_friends_read_active" on public.elsewhere_away_messages;
create policy "away_friends_read_active" on public.elsewhere_away_messages for select to authenticated
  using (is_active and public.elsewhere_away_visible(user_id));

-- ── Archive ────────────────────────────────────────────────────────────────────────────────────
-- Every card a signed-in person saves or shares. Only they can see it.
create table if not exists public.elsewhere_away_archive (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 280),
  style jsonb not null default '{}'::jsonb check (jsonb_typeof(style) = 'object' and pg_column_size(style) <= 2048),
  created_at timestamptz not null default now()
);
create index if not exists elsewhere_away_archive_user_idx on public.elsewhere_away_archive(user_id, created_at desc);
alter table public.elsewhere_away_archive enable row level security;
revoke all on public.elsewhere_away_archive from anon;
grant select, delete on public.elsewhere_away_archive to authenticated;
drop policy if exists "away_archive_owner_read" on public.elsewhere_away_archive;
create policy "away_archive_owner_read" on public.elsewhere_away_archive for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "away_archive_owner_delete" on public.elsewhere_away_archive;
create policy "away_archive_owner_delete" on public.elsewhere_away_archive for delete to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.archive_elsewhere_away(body text, style jsonb default '{}'::jsonb)
returns public.elsewhere_away_archive
language plpgsql
security definer
set search_path to ''
as $$
declare me uuid := auth.uid(); result public.elsewhere_away_archive;
begin
  if me is null or not exists (select 1 from public.elsewhere_profiles where id = me) then
    raise exception 'Sign in to Elsewhere to keep an archive.' using errcode = '42501';
  end if;
  if body is null or char_length(btrim(body)) not between 1 and 280 then raise exception 'Away messages are 1 to 280 characters.'; end if;
  if style is null or jsonb_typeof(style) <> 'object' then style := '{}'::jsonb; end if;
  insert into public.elsewhere_away_archive(user_id, body, style) values (me, btrim(body), style) returning * into result;
  -- Keep the newest 200.
  delete from public.elsewhere_away_archive a where a.user_id = me and a.id in (
    select id from public.elsewhere_away_archive where user_id = me order by created_at desc offset 200);
  return result;
end;
$$;
revoke all on function public.archive_elsewhere_away(text, jsonb) from public, anon;
grant execute on function public.archive_elsewhere_away(text, jsonb) to authenticated;

-- Sets (or replaces) your away message, turns it on and adds it to your archive.
create or replace function public.set_elsewhere_away(body text, style jsonb default '{}'::jsonb, auto_reply boolean default false)
returns public.elsewhere_away_messages
language plpgsql
security definer
set search_path to ''
as $$
declare me uuid := auth.uid(); result public.elsewhere_away_messages;
begin
  if me is null or not exists (select 1 from public.elsewhere_profiles where id = me) then
    raise exception 'Sign in to Elsewhere to set an away message.' using errcode = '42501';
  end if;
  if body is null or char_length(btrim(body)) not between 1 and 280 then raise exception 'Away messages are 1 to 280 characters.'; end if;
  if style is null or jsonb_typeof(style) <> 'object' then style := '{}'::jsonb; end if;
  insert into public.elsewhere_away_messages as a (user_id, body, style, auto_reply, is_active, away_since, updated_at)
    values (me, btrim(body), style, coalesce(auto_reply, false), true, now(), now())
    on conflict (user_id) do update set body = excluded.body, style = excluded.style, auto_reply = excluded.auto_reply,
      is_active = true, away_since = case when a.is_active then a.away_since else now() end, updated_at = now()
    returning * into result;
  insert into public.elsewhere_away_archive(user_id, body, style) values (me, btrim(body), style);
  delete from public.elsewhere_away_archive a where a.user_id = me and a.id in (
    select id from public.elsewhere_away_archive where user_id = me order by created_at desc offset 200);
  return result;
end;
$$;
revoke all on function public.set_elsewhere_away(text, jsonb, boolean) from public, anon;
grant execute on function public.set_elsewhere_away(text, jsonb, boolean) to authenticated;

-- "Yes, I'm back": turns your away message off (it stays saved for next time).
create or replace function public.clear_elsewhere_away()
returns void
language sql
security definer
set search_path to ''
as $$
  update public.elsewhere_away_messages set is_active = false, updated_at = now() where user_id = auth.uid();
$$;
revoke all on function public.clear_elsewhere_away() from public, anon;
grant execute on function public.clear_elsewhere_away() to authenticated;

-- ── Share link ─────────────────────────────────────────────────────────────────────────────────
-- The public /brb/?u=<handle> page. Returns only handle, body and style, and only while the away
-- message is active. Nothing for blocked viewers.
create or replace function public.get_elsewhere_away_card(target_handle text)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare me uuid := auth.uid(); person public.elsewhere_profiles; away public.elsewhere_away_messages;
begin
  select * into person from public.elsewhere_profiles where handle = lower(btrim(coalesce(target_handle, '')));
  if person.id is null then return null; end if;
  if me is not null and me <> person.id and elsewhere_internal.blocked(me, person.id) then return null; end if;
  select * into away from public.elsewhere_away_messages where user_id = person.id and is_active;
  if away.user_id is null then return null; end if;
  return jsonb_build_object('handle', person.handle, 'body', away.body, 'style', away.style);
end;
$$;
revoke all on function public.get_elsewhere_away_card(text) from public;
grant execute on function public.get_elsewhere_away_card(text) to anon, authenticated;

-- ── Auto-reply ─────────────────────────────────────────────────────────────────────────────────
-- New message kind 'auto' (keeps every existing kind). send_elsewhere_message still refuses 'auto',
-- so only the trigger below can write one.
alter table public.elsewhere_messages drop constraint if exists elsewhere_messages_kind_check;
alter table public.elsewhere_messages add constraint elsewhere_messages_kind_check
  check (kind = any (array['message', 'nudge', 'image', 'gif', 'auto']));

-- When each person last auto-replied to each sender (at most once per pair every 30 minutes).
create table if not exists public.elsewhere_auto_reply_log (
  recipient_id uuid not null references public.elsewhere_profiles(id) on delete cascade,
  sender_id uuid not null references public.elsewhere_profiles(id) on delete cascade,
  replied_at timestamptz not null default now(),
  primary key (recipient_id, sender_id)
);
alter table public.elsewhere_auto_reply_log enable row level security;
revoke all on public.elsewhere_auto_reply_log from anon, authenticated;

create or replace function elsewhere_internal.brb_auto_reply()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare away public.elsewhere_away_messages; who text;
begin
  -- Only plain DMs. Never answer an 'auto' message, so two away people can't loop.
  if new.kind is distinct from 'message' then return new; end if;
  select * into away from public.elsewhere_away_messages
    where user_id = new.recipient_id and is_active and auto_reply;
  if away.user_id is null then return new; end if;
  if elsewhere_internal.blocked(new.sender_id, new.recipient_id) then return new; end if;
  insert into public.elsewhere_auto_reply_log as l (recipient_id, sender_id, replied_at)
    values (new.recipient_id, new.sender_id, now())
    on conflict (recipient_id, sender_id) do update set replied_at = excluded.replied_at
      where l.replied_at <= now() - interval '30 minutes';
  if not found then return new; end if;
  select handle into who from public.elsewhere_profiles where id = new.recipient_id;
  insert into public.elsewhere_messages(sender_id, recipient_id, client_id, text_body, kind)
    values (new.recipient_id, new.sender_id, gen_random_uuid(),
      'Auto-response from @' || coalesce(who, 'someone') || ': ' || away.body, 'auto');
  return new;
end;
$$;
revoke all on function elsewhere_internal.brb_auto_reply() from public, anon, authenticated;

drop trigger if exists elsewhere_brb_auto_reply on public.elsewhere_messages;
create trigger elsewhere_brb_auto_reply after insert on public.elsewhere_messages
  for each row when (new.kind = 'message') execute function elsewhere_internal.brb_auto_reply();

-- ── Anonymous counter ──────────────────────────────────────────────────────────────────────────
-- Daily totals only: no user ids, no IPs. Anyone can add one; only the owner/service role can read.
create table if not exists public.elsewhere_brb_stats (
  day date primary key default current_date,
  cards_made bigint not null default 0,
  signup_started bigint not null default 0,
  signup_finished bigint not null default 0
);
alter table public.elsewhere_brb_stats enable row level security;
revoke all on public.elsewhere_brb_stats from anon, authenticated;
grant select on public.elsewhere_brb_stats to service_role;

create or replace function public.bump_elsewhere_brb_stat(stat text)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  if stat = 'cards_made' then
    insert into public.elsewhere_brb_stats as s (day, cards_made) values (current_date, 1)
      on conflict (day) do update set cards_made = s.cards_made + 1;
  elsif stat = 'signup_started' then
    insert into public.elsewhere_brb_stats as s (day, signup_started) values (current_date, 1)
      on conflict (day) do update set signup_started = s.signup_started + 1;
  elsif stat = 'signup_finished' then
    insert into public.elsewhere_brb_stats as s (day, signup_finished) values (current_date, 1)
      on conflict (day) do update set signup_finished = s.signup_finished + 1;
  else
    raise exception 'Unknown counter.';
  end if;
end;
$$;
revoke all on function public.bump_elsewhere_brb_stat(text) from public;
grant execute on function public.bump_elsewhere_brb_stat(text) to anon, authenticated;
