-- Elsewhere: change your display name and @handle from Edit Profile | run once in the Supabase SQL Editor (after 01–23).
--
-- Everything in Elsewhere links people by account id, never by @handle, so a new handle keeps all messages, friends,
-- posts, guestbooks and webrings. Safety rules:
--   • @handles: 3–30 characters, lowercase letters, numbers, _ and . (same as sign-up); some official names are reserved.
--   • A handle can be changed once every 14 days.
--   • The old handle stays held for 30 days: old profile links forward to the new handle, and nobody else can grab it.
--   • Display names: 1–60 characters, change any time.
-- After this runs, the app can't edit the profile row directly anymore; it goes through these checked functions.

alter table public.elsewhere_profiles add column if not exists handle_changed_at timestamptz;

create table if not exists public.elsewhere_handle_history (
  old_handle text not null,
  profile_id uuid not null references public.elsewhere_profiles(id) on delete cascade,
  changed_at timestamptz not null default now(),
  primary key (old_handle, changed_at)
);
create index if not exists elsewhere_handle_history_lookup on public.elsewhere_handle_history(old_handle, changed_at desc);
alter table public.elsewhere_handle_history enable row level security;
revoke all on public.elsewhere_handle_history from anon, authenticated;

-- Names and handles now change only through the functions below.
revoke update on public.elsewhere_profiles from authenticated;

create schema if not exists elsewhere_internal;

-- True when a handle is being held for someone else (they changed away from it in the last 30 days).
create or replace function elsewhere_internal.handle_held_for_other(wanted text, me uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.elsewhere_handle_history h
                 where h.old_handle = wanted and h.profile_id <> coalesce(me, '00000000-0000-0000-0000-000000000000'::uuid)
                   and h.changed_at > now() - interval '30 days')
$$;

create or replace function elsewhere_internal.handle_reserved(wanted text)
returns boolean language sql immutable set search_path to '' as $$
  select wanted = any (array['admin', 'administrator', 'elsewhere', 'elsewhereos', 'elsewhere_os', 'cyberstudios', 'cyberstudiostm',
    'support', 'help', 'moderator', 'mod', 'mods', 'staff', 'official', 'system', 'root', 'null', 'undefined', 'me', 'home',
    'app', 'settings', 'security', 'info'])
$$;

-- New accounts can't sign up with a handle that's being held for someone who just changed theirs.
create or replace function elsewhere_internal.block_held_handles()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if elsewhere_internal.handle_held_for_other(new.handle, new.id) then
    raise exception 'That handle is taken.' using errcode = '23505';
  end if;
  return new;
end $$;
drop trigger if exists elsewhere_profiles_block_held_handles on public.elsewhere_profiles;
create trigger elsewhere_profiles_block_held_handles before insert on public.elsewhere_profiles
  for each row execute function elsewhere_internal.block_held_handles();

create or replace function public.change_elsewhere_display_name(new_name text)
returns text language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); cleaned text := btrim(coalesce(new_name, ''));
begin
  if me is null then raise exception 'Sign in to Elsewhere first.'; end if;
  if char_length(cleaned) < 1 or char_length(cleaned) > 60 then raise exception 'Your name needs 1 to 60 characters.'; end if;
  update public.elsewhere_profiles set display_name = cleaned where id = me;
  if not found then raise exception 'Pick your @handle in Messenger first.'; end if;
  return cleaned;
end $$;

create or replace function public.change_elsewhere_handle(new_handle text)
returns text language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); wanted text := lower(btrim(regexp_replace(coalesce(new_handle, ''), '^@', ''))); person public.elsewhere_profiles;
begin
  if me is null then raise exception 'Sign in to Elsewhere first.'; end if;
  select * into person from public.elsewhere_profiles where id = me for update;
  if person.id is null then raise exception 'Pick your @handle in Messenger first.'; end if;
  if wanted = person.handle then return wanted; end if;
  if wanted !~ '^[a-z0-9_.]{3,30}$' then
    raise exception 'Handles are 3 to 30 characters: lowercase letters, numbers, _ and . only.';
  end if;
  if elsewhere_internal.handle_reserved(wanted) then raise exception 'That handle is reserved.'; end if;
  if person.handle_changed_at is not null and person.handle_changed_at > now() - interval '14 days' then
    raise exception 'You can change your @handle again on %.', to_char(person.handle_changed_at + interval '14 days', 'Mon FMDD, YYYY');
  end if;
  if exists (select 1 from public.elsewhere_profiles p where p.handle = wanted) or elsewhere_internal.handle_held_for_other(wanted, me) then
    raise exception 'That handle is taken.';
  end if;
  insert into public.elsewhere_handle_history(old_handle, profile_id) values (person.handle, me);
  update public.elsewhere_profiles set handle = wanted, handle_changed_at = now() where id = me;
  return wanted;
end $$;

-- Old profile links: given a handle, returns the account's current handle (itself if it still exists).
create or replace function public.resolve_elsewhere_handle(old_handle text)
returns text language sql stable security definer set search_path to '' as $$
  select coalesce(
    (select p.handle from public.elsewhere_profiles p where p.handle = lower(old_handle)),
    (select p.handle from public.elsewhere_handle_history h join public.elsewhere_profiles p on p.id = h.profile_id
       where h.old_handle = lower(old_handle) and h.changed_at > now() - interval '30 days'
       order by h.changed_at desc limit 1))
$$;

revoke all on function public.change_elsewhere_display_name(text), public.change_elsewhere_handle(text) from public, anon;
grant execute on function public.change_elsewhere_display_name(text), public.change_elsewhere_handle(text) to authenticated;
grant execute on function public.resolve_elsewhere_handle(text) to anon, authenticated;
