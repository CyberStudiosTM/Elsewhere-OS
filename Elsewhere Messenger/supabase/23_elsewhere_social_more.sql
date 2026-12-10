-- Elsewhere Social, phases 2 + 3 | run once in the Supabase SQL Editor after 22 (safe to run again).
-- Phase 2: communities (e/…) with members, mods, bans, flair, pins, votes, hot/new/top and nested comments.
--          The three forum boards become e/general, e/showcase and e/help (old threads move with them).
-- Phase 3: Tumblr-style reblog chains, journal entries shared to the feed, ask boxes, following people.
-- Also: signed-out visitors can see the default-look profile (what the owner made public).
begin;

-- ── Communities ───────────────────────────────────────────────────────────────────────────────
create table if not exists public.elsewhere_communities (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9_]{3,24}$'),
  name text not null check (char_length(name) between 1 and 40),
  description text not null default '' check (char_length(description) <= 300),
  icon text not null default '🫧' check (char_length(icon) between 1 and 8),
  color text not null default '#d8277c' check (color ~ '^#[0-9a-fA-F]{6}$'),
  rules text[] not null default '{}' check (cardinality(rules) <= 10),
  flairs text[] not null default '{}' check (cardinality(flairs) <= 12),
  created_by uuid references public.elsewhere_profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.elsewhere_community_members (
  community uuid not null references public.elsewhere_communities(id) on delete cascade,
  person uuid not null references public.elsewhere_profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('member', 'mod', 'owner')),
  joined_at timestamptz not null default now(),
  primary key (community, person)
);
create index if not exists elsewhere_community_members_person_idx on public.elsewhere_community_members(person);
create table if not exists public.elsewhere_community_bans (
  community uuid not null references public.elsewhere_communities(id) on delete cascade,
  person uuid not null references public.elsewhere_profiles(id) on delete cascade,
  banned_by uuid references public.elsewhere_profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (community, person)
);
create table if not exists public.elsewhere_community_votes (
  post uuid not null references public.elsewhere_community_posts(id) on delete cascade,
  person uuid not null references public.elsewhere_profiles(id) on delete cascade,
  value smallint not null check (value in (-1, 1)),
  primary key (post, person)
);
alter table public.elsewhere_communities enable row level security;
alter table public.elsewhere_community_members enable row level security;
alter table public.elsewhere_community_bans enable row level security;
alter table public.elsewhere_community_votes enable row level security;
revoke all on public.elsewhere_communities, public.elsewhere_community_members, public.elsewhere_community_bans,
  public.elsewhere_community_votes from public, anon, authenticated;

alter table public.elsewhere_community_posts add column if not exists community uuid references public.elsewhere_communities(id) on delete cascade;
alter table public.elsewhere_community_posts add column if not exists flair text;
alter table public.elsewhere_community_posts add column if not exists pinned_at timestamptz;
create index if not exists elsewhere_community_posts_community_idx
  on public.elsewhere_community_posts(community, created_at desc, id desc) where removed_at is null;

-- Topics may live on a legacy board or in a community; titles up to 200 characters; title-only community posts.
alter table public.elsewhere_community_posts drop constraint if exists elsewhere_community_posts_check;
alter table public.elsewhere_community_posts drop constraint if exists elsewhere_community_kinds_ok;
alter table public.elsewhere_community_posts add constraint elsewhere_community_kinds_ok check (
  (kind = 'feed' and board is null and parent is null and title is null and community is null) or
  (kind = 'topic' and parent is null and title is not null and char_length(title) between 1 and 200 and (board is not null or community is not null)) or
  (kind = 'reply' and board is null and parent is not null and title is null and community is null));
alter table public.elsewhere_community_posts drop constraint if exists elsewhere_social_extras_ok;
alter table public.elsewhere_community_posts add constraint elsewhere_social_extras_ok check (
  cardinality(photos) <= 4 and cardinality(photo_alts) = cardinality(photos)
  and (mood is null or char_length(mood) between 1 and 40)
  and (now_playing is null or char_length(now_playing) between 1 and 120)
  and (repost_of is null or kind = 'feed')
  and (reply_to is null or kind = 'reply')
  and (flair is null or (kind = 'topic' and char_length(flair) between 1 and 24)));
alter table public.elsewhere_community_posts drop constraint if exists elsewhere_social_body_ok;
alter table public.elsewhere_community_posts add constraint elsewhere_social_body_ok check (
  char_length(body) <= 8000 and (body ~ '[^[:space:]]'
    or (kind = 'feed' and body = '')
    or (kind = 'topic' and community is not null and body = '')));

-- The three boards become communities.
insert into public.elsewhere_communities(slug, name, description, icon, color, rules, flairs, created_by)
select x.slug, x.name, x.description, x.icon, x.color, x.rules, x.flairs, (select id from public.elsewhere_profiles where handle = 'cyberthreed')
from (values
  ('general', 'General', 'Say hi and talk about anything.', '☕', '#e0a500', array['Be kind', 'No spam or self-promo floods', 'Keep it safe for everyone'], array['Chat', 'Question', 'Meta']),
  ('showcase', 'Show & Tell', 'Skins, pages, art, finds: show us what you made.', '💅', '#d8277c', array['Be kind', 'Credit the artist, always', 'No stolen work or reuploads'], array['Showcase', 'WIP', 'Skin', 'Profile', 'Art', 'Trade']),
  ('help', 'Help', 'Questions about Elsewhere. Answers from the community and the team.', '🛟', '#1a7ad6', array['Be kind', 'Search before asking', 'Mark solved threads'], array['Question', 'Bug', 'Solved'])
) as x(slug, name, description, icon, color, rules, flairs)
on conflict (slug) do nothing;
insert into public.elsewhere_community_members(community, person, role)
select c.id, p.id, 'owner' from public.elsewhere_communities c join public.elsewhere_profiles p on p.handle = 'cyberthreed'
where c.slug in ('general', 'showcase', 'help') on conflict (community, person) do update set role = 'owner';
update public.elsewhere_community_posts p set community = c.id from public.elsewhere_communities c
  where p.kind = 'topic' and p.community is null and p.board = c.slug;

-- Old Forums clients still post to a board: file those threads in the matching community.
create or replace function elsewhere_internal.board_to_community()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.kind = 'topic' and new.community is null and new.board is not null then
    select id into new.community from public.elsewhere_communities where slug = new.board;
  end if;
  return new;
end $$;
drop trigger if exists elsewhere_board_to_community on public.elsewhere_community_posts;
create trigger elsewhere_board_to_community before insert on public.elsewhere_community_posts
  for each row execute function elsewhere_internal.board_to_community();

create or replace function elsewhere_internal.community_role(p_community uuid, p_person uuid)
returns text language sql stable security definer set search_path to '' as $$
  select case when elsewhere_internal.moderator(p_person) then 'admin' else
    (select role from public.elsewhere_community_members where community = p_community and person = p_person) end;
$$;
create or replace function elsewhere_internal.community_mod(p_community uuid, p_person uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce(elsewhere_internal.community_role(p_community, p_person) in ('mod', 'owner', 'admin'), false);
$$;
create or replace function elsewhere_internal.post_community(p_post uuid)
returns uuid language sql stable security definer set search_path to '' as $$
  select coalesce(p.community, t.community) from public.elsewhere_community_posts p
  left join public.elsewhere_community_posts t on t.id = p.parent where p.id = p_post;
$$;

create or replace function elsewhere_internal.community_card(c public.elsewhere_communities, p_viewer uuid)
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('slug', c.slug, 'name', c.name, 'description', c.description, 'icon', c.icon, 'color', c.color,
    'members', (select count(*) from public.elsewhere_community_members m where m.community = c.id),
    'role', elsewhere_internal.community_role(c.id, p_viewer),
    'joined', exists (select 1 from public.elsewhere_community_members m where m.community = c.id and m.person = p_viewer),
    'posts_week', (select count(*) from public.elsewhere_community_posts p where p.community = c.id and p.removed_at is null
      and p.created_at > now() - interval '7 days'));
$$;

create or replace function elsewhere_internal.score(p_post uuid)
returns int language sql stable security definer set search_path to '' as $$
  select coalesce(sum(value), 0)::int from public.elsewhere_community_votes where post = p_post;
$$;

create or replace function elsewhere_internal.topic_card(p_id uuid, p_viewer uuid, p_full boolean default false)
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id', p.id, 'title', p.title, 'body', case when p_full then p.body else left(p.body, 400) end,
    'flair', p.flair, 'pinned', p.pinned_at is not null, 'created_at', p.created_at, 'mine', p.author = p_viewer,
    'handle', a.handle, 'display_name', a.display_name, 'avatar', elsewhere_internal.avatar_for(p_viewer, p.author),
    'photos', (select coalesce(jsonb_agg(jsonb_build_object('path', ph.path, 'alt', coalesce(p.photo_alts[ph.n], '')) order by ph.n), '[]'::jsonb)
      from unnest(p.photos) with ordinality as ph(path, n)),
    'score', elsewhere_internal.score(p.id),
    'my_vote', (select value from public.elsewhere_community_votes where post = p.id and person = p_viewer),
    'comments', (select count(*) from public.elsewhere_community_posts r where r.parent = p.id and r.removed_at is null
      and not elsewhere_internal.blocked(p_viewer, r.author)),
    'community', (select jsonb_build_object('slug', c.slug, 'name', c.name, 'icon', c.icon, 'color', c.color)
      from public.elsewhere_communities c where c.id = p.community),
    'can_remove', p.author = p_viewer or elsewhere_internal.community_mod(p.community, p_viewer),
    'can_pin', elsewhere_internal.community_mod(p.community, p_viewer))
  from public.elsewhere_community_posts p join public.elsewhere_profiles a on a.id = p.author
  where p.id = p_id and p.kind = 'topic' and p.removed_at is null and not elsewhere_internal.blocked(p_viewer, p.author);
$$;

-- Community photos can be read like feed photos.
create or replace function public.can_read_elsewhere_feed_photo(p_path text)
returns boolean language sql stable security definer set search_path to '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.elsewhere_community_posts p where (p.photo_path = p_path or p_path = any(p.photos))
      and p.kind in ('feed', 'topic') and p.removed_at is null and not elsewhere_internal.blocked(auth.uid(), p.author)
  );
$$;

create or replace function public.list_elsewhere_communities(p_query text default null, p_mine boolean default false)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare me uuid := auth.uid(); q text := lower(btrim(coalesce(p_query, '')));
begin
  if me is null then raise exception 'Sign in to Elsewhere.' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(x.card order by (x.card ->> 'members')::int desc, x.card ->> 'slug'), '[]'::jsonb) from (
    select elsewhere_internal.community_card(c, me) as card from public.elsewhere_communities c
    where (q = '' or c.slug like '%' || q || '%' or lower(c.name) like '%' || q || '%')
      and (not p_mine or exists (select 1 from public.elsewhere_community_members m where m.community = c.id and m.person = me))
    limit 100) x);
end $$;

create or replace function public.get_elsewhere_community_page(p_slug text, p_sort text default 'hot', p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare me uuid := auth.uid(); c public.elsewhere_communities; items jsonb;
begin
  if me is null then raise exception 'Sign in to Elsewhere.' using errcode = '42501'; end if;
  select * into c from public.elsewhere_communities where slug = lower(btrim(coalesce(p_slug, '')));
  if c.id is null then return jsonb_build_object('missing', true); end if;
  if p_sort not in ('hot', 'new', 'top_week', 'top_all') then raise exception 'Invalid sort.' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(elsewhere_internal.topic_card(x.id, me) order by x.ord), '[]'::jsonb) into items from (
    select t.id, row_number() over (order by (t.pinned_at is not null and p_offset = 0) desc,
      case p_sort when 'hot' then (t.score + 1) / power(extract(epoch from now() - t.created_at) / 3600 + 2, 1.5)
        when 'new' then extract(epoch from t.created_at) else t.score end desc, t.created_at desc, t.id desc) as ord
    from (select p.id, p.created_at, p.pinned_at, elsewhere_internal.score(p.id) as score
      from public.elsewhere_community_posts p where p.community = c.id and p.kind = 'topic' and p.removed_at is null
        and not elsewhere_internal.blocked(me, p.author)
        and (p_sort <> 'top_week' or p.created_at > now() - interval '7 days')) t
    order by ord offset greatest(coalesce(p_offset, 0), 0) limit 21) x;
  return jsonb_build_object('community', elsewhere_internal.community_card(c, me) || jsonb_build_object(
      'rules', to_jsonb(c.rules), 'flairs', to_jsonb(c.flairs), 'created_at', c.created_at,
      'banned', exists (select 1 from public.elsewhere_community_bans b where b.community = c.id and b.person = me),
      'mods', (select coalesce(jsonb_agg(jsonb_build_object('handle', a.handle, 'display_name', a.display_name, 'role', m.role,
          'avatar', elsewhere_internal.avatar_for(me, a.id)) order by m.role desc, m.joined_at), '[]'::jsonb)
        from public.elsewhere_community_members m join public.elsewhere_profiles a on a.id = m.person
        where m.community = c.id and m.role in ('mod', 'owner'))),
    'items', items - 20, 'more', jsonb_array_length(items) > 20);
end $$;

create or replace function public.get_elsewhere_community_thread(p_post uuid, p_sort text default 'best')
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare me uuid := auth.uid(); topic jsonb; c public.elsewhere_communities; items jsonb;
begin
  if me is null then raise exception 'Sign in to Elsewhere.' using errcode = '42501'; end if;
  topic := elsewhere_internal.topic_card(p_post, me, true);
  if topic is null then return jsonb_build_object('missing', true); end if;
  select * into c from public.elsewhere_communities where id = (select community from public.elsewhere_community_posts where id = p_post);
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'body', r.body, 'created_at', r.created_at, 'reply_to', r.reply_to,
      'mine', r.author = me, 'handle', a.handle, 'display_name', a.display_name, 'avatar', elsewhere_internal.avatar_for(me, a.id),
      'score', r.score, 'my_vote', (select value from public.elsewhere_community_votes v where v.post = r.id and v.person = me),
      'op', r.author = (select author from public.elsewhere_community_posts where id = p_post),
      'can_remove', r.author = me or elsewhere_internal.community_mod(c.id, me))
    order by case when p_sort in ('new', 'old') then 0 else -r.score end, case when p_sort = 'old' then r.created_at end,
      r.created_at desc), '[]'::jsonb) into items
  from (select p.*, elsewhere_internal.score(p.id) as score from public.elsewhere_community_posts p
    where p.parent = p_post and p.kind = 'reply' and p.removed_at is null and not elsewhere_internal.blocked(me, p.author)
    order by p.created_at limit 500) r
  join public.elsewhere_profiles a on a.id = r.author;
  return jsonb_build_object('post', topic, 'items', items,
    'community', case when c.id is null then null else elsewhere_internal.community_card(c, me) || jsonb_build_object(
      'rules', to_jsonb(c.rules), 'flairs', to_jsonb(c.flairs),
      'banned', exists (select 1 from public.elsewhere_community_bans b where b.community = c.id and b.person = me)) end);
end $$;

create or replace function public.create_elsewhere_community(p_slug text, p_name text, p_description text default '',
  p_icon text default '🫧', p_color text default '#d8277c', p_rules text[] default '{}', p_flairs text[] default '{}')
returns text language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); s text := lower(btrim(coalesce(p_slug, ''))); made uuid;
begin
  if me is null or not exists (select 1 from public.elsewhere_profiles where id = me) then
    raise exception 'Set up your Elsewhere profile first.' using errcode = '42501';
  end if;
  if s !~ '^[a-z0-9_]{3,24}$' then raise exception 'Use 3 to 24 letters, numbers or underscores for the e/ name.' using errcode = '22023'; end if;
  if s in ('admin', 'mods', 'elsewhere', 'official', 'support', 'staff', 'cyberstudios', 'all', 'popular', 'home') and not elsewhere_internal.moderator(me) then
    raise exception 'That name is reserved.' using errcode = '22023';
  end if;
  if exists (select 1 from public.elsewhere_communities where slug = s) then raise exception 'e/% already exists.', s using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text, 23));
  if (select count(*) from public.elsewhere_communities where created_by = me and created_at > now() - interval '1 day') >= 3 then
    raise exception 'You can start up to three communities a day.' using errcode = '22023';
  end if;
  insert into public.elsewhere_communities(slug, name, description, icon, color, rules, flairs, created_by)
    values (s, btrim(p_name), btrim(coalesce(p_description, '')), coalesce(nullif(btrim(p_icon), ''), '🫧'), coalesce(p_color, '#d8277c'),
      coalesce((select array_agg(left(btrim(r), 120)) from unnest(p_rules) r where btrim(r) <> ''), '{}'),
      coalesce((select array_agg(left(btrim(f), 24)) from unnest(p_flairs) f where btrim(f) <> ''), '{}'), me)
    returning id into made;
  insert into public.elsewhere_community_members(community, person, role) values (made, me, 'owner');
  return s;
end $$;

create or replace function public.update_elsewhere_community(p_slug text, p_name text, p_description text, p_icon text,
  p_color text, p_rules text[], p_flairs text[])
returns void language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); c uuid;
begin
  select id into c from public.elsewhere_communities where slug = lower(btrim(coalesce(p_slug, '')));
  if c is null or not elsewhere_internal.community_mod(c, me) then raise exception 'Only this community’s mods can change it.' using errcode = '42501'; end if;
  update public.elsewhere_communities set name = btrim(p_name), description = btrim(coalesce(p_description, '')),
    icon = coalesce(nullif(btrim(p_icon), ''), icon), color = coalesce(p_color, color),
    rules = coalesce((select array_agg(left(btrim(r), 120)) from unnest(p_rules) r where btrim(r) <> ''), '{}'),
    flairs = coalesce((select array_agg(left(btrim(f), 24)) from unnest(p_flairs) f where btrim(f) <> ''), '{}')
  where id = c;
end $$;

create or replace function public.join_elsewhere_community(p_slug text, p_join boolean)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); c public.elsewhere_communities;
begin
  if me is null or not exists (select 1 from public.elsewhere_profiles where id = me) then raise exception 'Set up your profile first.' using errcode = '42501'; end if;
  select * into c from public.elsewhere_communities where slug = lower(btrim(coalesce(p_slug, '')));
  if c.id is null then raise exception 'This community doesn’t exist.' using errcode = '22023'; end if;
  if p_join then
    if exists (select 1 from public.elsewhere_community_bans where community = c.id and person = me) then
      raise exception 'You can’t join this community.' using errcode = '42501';
    end if;
    insert into public.elsewhere_community_members(community, person) values (c.id, me) on conflict do nothing;
  else
    if (select role from public.elsewhere_community_members where community = c.id and person = me) = 'owner'
      and (select count(*) from public.elsewhere_community_members where community = c.id and role = 'owner') = 1 then
      raise exception 'Make someone else an owner before you leave.' using errcode = '22023';
    end if;
    delete from public.elsewhere_community_members where community = c.id and person = me;
  end if;
  return elsewhere_internal.community_card(c, me);
end $$;

create or replace function public.post_elsewhere_community_topic(p_slug text, p_title text, p_body text default '',
  p_flair text default null, p_photos text[] default '{}', p_alts text[] default '{}')
returns uuid language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); c public.elsewhere_communities; written uuid; pics text[] := coalesce(p_photos, '{}');
  alts text[] := coalesce(p_alts, '{}'); i int;
begin
  if me is null or not exists (select 1 from public.elsewhere_profiles where id = me) then raise exception 'Set up your profile first.' using errcode = '42501'; end if;
  select * into c from public.elsewhere_communities where slug = lower(btrim(coalesce(p_slug, '')));
  if c.id is null then raise exception 'This community doesn’t exist.' using errcode = '22023'; end if;
  if exists (select 1 from public.elsewhere_community_bans where community = c.id and person = me) then
    raise exception 'You can’t post in this community.' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_title, ''))) not between 1 and 200 or char_length(coalesce(p_body, '')) > 8000 then
    raise exception 'Add a title (up to 200 characters) and keep the post under 8,000.' using errcode = '22023';
  end if;
  if p_flair is not null and not (p_flair = any(c.flairs)) then raise exception 'Pick one of this community’s flairs.' using errcode = '22023'; end if;
  if cardinality(pics) > 4 or cardinality(alts) <> cardinality(pics) then raise exception 'Add up to four photos, each with a short description.' using errcode = '22023'; end if;
  for i in 1 .. coalesce(cardinality(pics), 0) loop
    if pics[i] !~ ('^' || me::text || '/[0-9a-f-]{36}\.(png|jpg|webp|gif)$')
      or not exists (select 1 from storage.objects where bucket_id = 'elsewhere-feed-photos' and name = pics[i])
      or char_length(btrim(coalesce(alts[i], ''))) not between 1 and 180 then
      raise exception 'Add a short description for each uploaded photo.' using errcode = '22023';
    end if;
    alts[i] := btrim(alts[i]);
  end loop;
  perform pg_advisory_xact_lock(hashtextextended(me::text, 20));
  if (select count(*) from public.elsewhere_community_posts where author = me and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'You’ve reached the hourly posting limit. Try again later.' using errcode = '22023';
  end if;
  insert into public.elsewhere_community_members(community, person) values (c.id, me) on conflict do nothing;
  insert into public.elsewhere_community_posts(author, kind, community, title, body, flair, photos, photo_alts)
    values (me, 'topic', c.id, btrim(p_title), btrim(coalesce(p_body, '')), p_flair, pics, alts) returning id into written;
  insert into public.elsewhere_community_votes(post, person, value) values (written, me, 1);
  return written;
end $$;

create or replace function public.reply_elsewhere_community(p_post uuid, p_body text, p_reply_to uuid default null)
returns uuid language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); c uuid; written uuid;
begin
  if me is null or not exists (select 1 from public.elsewhere_profiles where id = me) then raise exception 'Set up your profile first.' using errcode = '42501'; end if;
  if p_body is null or p_body !~ '[^[:space:]]' or char_length(p_body) > 8000 then raise exception 'Write a reply of up to 8,000 characters.' using errcode = '22023'; end if;
  select community into c from public.elsewhere_community_posts p where p.id = p_post and p.kind = 'topic' and p.removed_at is null
    and not elsewhere_internal.blocked(me, p.author) for share;
  if not found then raise exception 'This thread is unavailable.' using errcode = '22023'; end if;
  if c is not null and exists (select 1 from public.elsewhere_community_bans where community = c and person = me) then
    raise exception 'You can’t reply in this community.' using errcode = '42501';
  end if;
  if p_reply_to is not null and not exists (select 1 from public.elsewhere_community_posts r where r.id = p_reply_to
    and r.parent = p_post and r.kind = 'reply' and r.removed_at is null and not elsewhere_internal.blocked(me, r.author)) then
    raise exception 'This comment is unavailable.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text, 20));
  if (select count(*) from public.elsewhere_community_posts where author = me and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'You’ve reached the hourly posting limit. Try again later.' using errcode = '22023';
  end if;
  insert into public.elsewhere_community_posts(author, kind, body, parent, reply_to)
    values (me, 'reply', btrim(p_body), p_post, p_reply_to) returning id into written;
  insert into public.elsewhere_community_votes(post, person, value) values (written, me, 1);
  return written;
end $$;

create or replace function public.vote_elsewhere_community(p_post uuid, p_value int)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid();
begin
  if me is null or not exists (select 1 from public.elsewhere_profiles where id = me) then raise exception 'Set up your profile first.' using errcode = '42501'; end if;
  perform 1 from public.elsewhere_community_posts p where p.id = p_post and p.kind in ('topic', 'reply') and p.removed_at is null
    and not elsewhere_internal.blocked(me, p.author);
  if not found then raise exception 'This post is unavailable.' using errcode = '22023'; end if;
  if p_value = 0 then delete from public.elsewhere_community_votes where post = p_post and person = me;
  elsif p_value in (-1, 1) then
    insert into public.elsewhere_community_votes(post, person, value) values (p_post, me, p_value)
      on conflict (post, person) do update set value = excluded.value;
  else raise exception 'Vote up, down or clear.' using errcode = '22023';
  end if;
  return jsonb_build_object('score', elsewhere_internal.score(p_post),
    'my_vote', (select value from public.elsewhere_community_votes where post = p_post and person = me));
end $$;

create or replace function public.pin_elsewhere_community_post(p_post uuid, p_pin boolean)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if not elsewhere_internal.community_mod(elsewhere_internal.post_community(p_post), auth.uid()) then
    raise exception 'Only this community’s mods can pin posts.' using errcode = '42501';
  end if;
  update public.elsewhere_community_posts set pinned_at = case when p_pin then now() end where id = p_post and kind = 'topic';
end $$;

create or replace function public.set_elsewhere_community_role(p_slug text, p_handle text, p_role text)
returns void language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); c uuid; who uuid;
begin
  select id into c from public.elsewhere_communities where slug = lower(btrim(coalesce(p_slug, '')));
  if c is null or coalesce(elsewhere_internal.community_role(c, me), '') not in ('owner', 'admin') then
    raise exception 'Only the community owner can choose mods.' using errcode = '42501';
  end if;
  if p_role not in ('member', 'mod', 'owner') then raise exception 'Choose member, mod or owner.' using errcode = '22023'; end if;
  select id into who from public.elsewhere_profiles where handle = lower(btrim(coalesce(p_handle, '')));
  if who is null or not exists (select 1 from public.elsewhere_community_members m where m.community = c and m.person = who) then
    raise exception 'They need to join the community first.' using errcode = '22023';
  end if;
  update public.elsewhere_community_members m set role = p_role where m.community = c and m.person = who;
  if (select count(*) from public.elsewhere_community_members where community = c and role = 'owner') = 0 then
    raise exception 'A community needs at least one owner.' using errcode = '22023';
  end if;
end $$;

create or replace function public.ban_elsewhere_community(p_slug text, p_handle text, p_ban boolean)
returns void language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); c uuid; who uuid;
begin
  select id into c from public.elsewhere_communities where slug = lower(btrim(coalesce(p_slug, '')));
  if c is null or not elsewhere_internal.community_mod(c, me) then raise exception 'Only this community’s mods can ban.' using errcode = '42501'; end if;
  select id into who from public.elsewhere_profiles where handle = lower(btrim(coalesce(p_handle, '')));
  if who is null or who = me then raise exception 'Choose someone else.' using errcode = '22023'; end if;
  if elsewhere_internal.community_role(c, who) in ('owner', 'admin') then raise exception 'Owners can’t be banned.' using errcode = '42501'; end if;
  if p_ban then
    insert into public.elsewhere_community_bans(community, person, banned_by) values (c, who, me) on conflict do nothing;
    delete from public.elsewhere_community_members where community = c and person = who;
  else
    delete from public.elsewhere_community_bans where community = c and person = who;
  end if;
end $$;

-- Authors, Elsewhere moderators, community mods, and (for comments) the owner of a feed post can remove.
create or replace function public.remove_elsewhere_community_post(p_id uuid)
returns void language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in to Elsewhere.' using errcode = '42501'; end if;
  update public.elsewhere_community_posts p set removed_at = now()
    where p.id = p_id and p.removed_at is null and (p.author = me or elsewhere_internal.moderator(me)
      or elsewhere_internal.community_mod(elsewhere_internal.post_community(p.id), me)
      or (p.kind = 'reply' and exists (select 1 from public.elsewhere_community_posts r
        where r.id = p.parent and r.kind = 'feed' and r.author = me)));
  if elsewhere_internal.moderator(me) or elsewhere_internal.community_mod(elsewhere_internal.post_community(p_id), me) then
    update public.elsewhere_post_reports set resolved_at = now() where post = p_id and resolved_at is null;
  end if;
end $$;

-- ── Phase 3: reblogs, journal shares, asks, follows ───────────────────────────────────────────
alter table public.elsewhere_community_posts add column if not exists reblog boolean not null default false;
alter table public.elsewhere_community_posts add column if not exists journal_entry uuid references public.elsewhere_journal_entries(id) on delete set null;

create table if not exists public.elsewhere_follows (
  follower uuid not null references public.elsewhere_profiles(id) on delete cascade,
  followee uuid not null references public.elsewhere_profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower, followee),
  check (follower <> followee)
);
create index if not exists elsewhere_follows_followee_idx on public.elsewhere_follows(followee);
create table if not exists public.elsewhere_asks (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.elsewhere_profiles(id) on delete cascade,
  asker uuid not null references public.elsewhere_profiles(id) on delete cascade,
  anonymous boolean not null default false,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  answer text check (answer is null or char_length(btrim(answer)) between 1 and 2000),
  answered_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists elsewhere_asks_owner_idx on public.elsewhere_asks(owner, created_at desc);
alter table public.elsewhere_follows enable row level security;
alter table public.elsewhere_asks enable row level security;
revoke all on public.elsewhere_follows, public.elsewhere_asks from public, anon, authenticated;
alter table public.elsewhere_community_posts add column if not exists ask uuid references public.elsewhere_asks(id) on delete set null;

alter table public.elsewhere_notifications drop constraint if exists elsewhere_notifications_kind_check;
alter table public.elsewhere_notifications drop constraint if exists elsewhere_notifications_kind_ok;
alter table public.elsewhere_notifications add constraint elsewhere_notifications_kind_ok check (kind in ('reaction', 'comment', 'reply', 'mention',
  'repost', 'wall', 'friend_request', 'friend_accept', 'forum_reply', 'follow', 'ask', 'answer', 'reblog'));

-- Posts in communities notify like threads; nested community replies tell the person being answered.
create or replace function elsewhere_internal.social_post_notify()
returns trigger language plpgsql security definer set search_path to '' as $$
declare
  target public.elsewhere_community_posts;
  root_author uuid;
  link uuid := new.id;
  skip uuid[] := '{}';
  mention text;
  who uuid;
begin
  begin
    if new.kind = 'reply' then
      select * into target from public.elsewhere_community_posts where id = new.parent;
      link := new.parent;
      if new.reply_to is not null then
        select author into root_author from public.elsewhere_community_posts where id = new.reply_to;
        perform elsewhere_internal.notify(root_author, new.author, 'reply', target.id, left(new.body, 140));
        skip := skip || root_author;
      end if;
      if not (target.author = any(skip)) then
        perform elsewhere_internal.notify(target.author, new.author, case when target.kind = 'topic' then 'forum_reply' else 'comment' end,
          target.id, left(new.body, 140));
      end if;
      skip := skip || target.author;
    elsif new.kind = 'feed' and new.repost_of is not null then
      select * into target from public.elsewhere_community_posts where id = new.repost_of;
      perform elsewhere_internal.notify(target.author, new.author, case when new.reblog then 'reblog' else 'repost' end,
        target.id, nullif(left(new.body, 140), ''));
      skip := skip || target.author;
    end if;
    for mention in
      select distinct rtrim(m[1], '.') from regexp_matches(lower(coalesce(new.title, '') || ' ' || new.body), '(?:^|[^a-z0-9_.@])@([a-z0-9_.]{3,30})', 'g') as m limit 10
    loop
      who := null;
      select id into who from public.elsewhere_profiles where handle = mention;
      if who is not null and not (who = any(skip)) then
        perform elsewhere_internal.notify(who, new.author, 'mention', link, left(new.body, 140));
      end if;
    end loop;
  exception when others then
    null;
  end;
  return null;
end $$;

create or replace function elsewhere_internal.follow_notify()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  begin perform elsewhere_internal.notify(new.followee, new.follower, 'follow'); exception when others then null; end;
  return null;
end $$;
drop trigger if exists elsewhere_follow_notify on public.elsewhere_follows;
create trigger elsewhere_follow_notify after insert on public.elsewhere_follows for each row execute function elsewhere_internal.follow_notify();

-- Feed posts now also carry reblog chains, a shared journal entry, an answered ask, and a notes count.
create or replace function elsewhere_internal.social_post(p_id uuid, p_viewer uuid, p_depth int default 0)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare base jsonb; chain jsonb := '[]'::jsonb; cur public.elsewhere_community_posts; steps int := 0;
begin
  select * into cur from public.elsewhere_community_posts where id = p_id;
  base := (select jsonb_build_object(
    'id', p.id, 'body', p.body, 'created_at', p.created_at, 'mine', p.author = p_viewer,
    'handle', a.handle, 'display_name', a.display_name, 'avatar', elsewhere_internal.avatar_for(p_viewer, p.author),
    'mood', p.mood, 'now_playing', p.now_playing,
    'photos', case
      when cardinality(p.photos) > 0 then (select jsonb_agg(jsonb_build_object('path', ph.path, 'alt', coalesce(p.photo_alts[ph.n], '')) order by ph.n)
        from unnest(p.photos) with ordinality as ph(path, n))
      when p.photo_path is not null then jsonb_build_array(jsonb_build_object('path', p.photo_path, 'alt', coalesce(p.photo_alt, '')))
      else '[]'::jsonb end,
    'comments', (select count(*) from public.elsewhere_community_posts c where c.parent = p.id and c.kind = 'reply'
      and c.removed_at is null and not elsewhere_internal.blocked(p_viewer, c.author)),
    'reactions', (select coalesce(jsonb_object_agg(q.reaction, q.total), '{}'::jsonb) from (
      select r.reaction, count(*) as total from public.elsewhere_feed_reactions r where r.post = p.id
        and not elsewhere_internal.blocked(p_viewer, r.author) group by r.reaction) q),
    'my_reaction', (select reaction from public.elsewhere_feed_reactions where post = p.id and author = p_viewer),
    'reposts', (select count(*) from public.elsewhere_community_posts r where r.repost_of = p.id and r.removed_at is null
      and not elsewhere_internal.blocked(p_viewer, r.author)),
    'reposted', exists (select 1 from public.elsewhere_community_posts r where r.repost_of = p.id and r.author = p_viewer
      and r.body = '' and cardinality(r.photos) = 0 and not r.reblog and r.removed_at is null),
    'plain_repost', p.repost_of is not null and p.body = '' and cardinality(p.photos) = 0 and not p.reblog,
    'reblog', p.reblog,
    'repost', case when p.repost_of is not null and p_depth = 0 then elsewhere_internal.social_post(p.repost_of, p_viewer, 1) end,
    'journal', (select jsonb_build_object('id', j.id, 'title', j.published ->> 'title', 'excerpt', left(j.published ->> 'body', 280),
        'handle', o.handle, 'display_name', o.display_name, 'tags', coalesce(j.published -> 'tags', '[]'::jsonb))
      from public.elsewhere_journal_entries j join public.elsewhere_profiles o on o.id = j.owner
      where j.id = p.journal_entry and j.published is not null
        and coalesce(elsewhere_internal.profile_access(p_viewer, j.owner), 'none') in ('owner', 'friend', 'visitor')),
    'ask', (select jsonb_build_object('body', k.body, 'anonymous', k.anonymous,
        'handle', case when k.anonymous then null else q.handle end, 'display_name', case when k.anonymous then null else q.display_name end)
      from public.elsewhere_asks k join public.elsewhere_profiles q on q.id = k.asker where k.id = p.ask),
    'latest', case when p_depth = 0 then (select coalesce(jsonb_agg(x.item order by x.created_at, x.id), '[]'::jsonb) from (
      select c.id, c.created_at, elsewhere_internal.social_comment(c.id, p_viewer) as item
        from public.elsewhere_community_posts c where c.parent = p.id and c.kind = 'reply' and c.removed_at is null
          and not elsewhere_internal.blocked(p_viewer, c.author)
        order by c.created_at desc, c.id desc limit 2) x) else '[]'::jsonb end,
    'can_remove', p.author = p_viewer or elsewhere_internal.moderator(p_viewer))
  from public.elsewhere_community_posts p join public.elsewhere_profiles a on a.id = p.author
  where p.id = p_id and p.kind = 'feed' and p.removed_at is null and not elsewhere_internal.blocked(p_viewer, p.author));
  if base is null then return null; end if;
  -- Reblog chain: who said what, oldest first (up to 8 steps back).
  if p_depth = 0 and cur.reblog then
    while cur.repost_of is not null and steps < 8 loop
      select * into cur from public.elsewhere_community_posts where id = cur.repost_of;
      exit when cur.id is null or cur.removed_at is not null or elsewhere_internal.blocked(p_viewer, cur.author);
      chain := jsonb_build_array((select jsonb_build_object('id', cur.id, 'body', cur.body, 'handle', a.handle, 'display_name', a.display_name,
          'avatar', elsewhere_internal.avatar_for(p_viewer, a.id),
          'photos', (select coalesce(jsonb_agg(jsonb_build_object('path', ph.path, 'alt', coalesce(cur.photo_alts[ph.n], '')) order by ph.n), '[]'::jsonb)
            from unnest(cur.photos) with ordinality as ph(path, n)))
        from public.elsewhere_profiles a where a.id = cur.author)) || chain;
      exit when not cur.reblog;
      steps := steps + 1;
    end loop;
  end if;
  return base || jsonb_build_object('chain', chain,
    'notes', (base ->> 'comments')::int + (base ->> 'reposts')::int
      + coalesce((select sum(value::int) from jsonb_each_text(base -> 'reactions')), 0));
end $$;

-- Plain reposts toggle; reblogs with no note are separate posts and never undo a repost.
create or replace function public.publish_elsewhere_social_post(
  p_body text, p_photos text[] default '{}', p_alts text[] default '{}', p_mood text default null,
  p_now_playing text default null, p_repost_of uuid default null
) returns uuid language plpgsql security definer set search_path to '' as $$
declare
  me uuid := auth.uid();
  clean text := btrim(coalesce(p_body, ''));
  pics text[] := coalesce(p_photos, '{}');
  alts text[] := coalesce(p_alts, '{}');
  feeling text := nullif(btrim(coalesce(p_mood, '')), '');
  playing text := nullif(btrim(coalesce(p_now_playing, '')), '');
  original public.elsewhere_community_posts;
  target uuid;
  existing uuid;
  written uuid;
  pic text;
  i int;
begin
  if me is null or not exists (select 1 from public.elsewhere_profiles where id = me) then
    raise exception 'Set up your Elsewhere profile before posting.' using errcode = '42501';
  end if;
  if char_length(clean) > 2000 then raise exception 'Keep posts under 2,000 characters.' using errcode = '22023'; end if;
  if cardinality(pics) > 4 or cardinality(alts) <> cardinality(pics) then
    raise exception 'Add up to four photos, each with a short description.' using errcode = '22023';
  end if;
  for i in 1 .. coalesce(cardinality(pics), 0) loop
    pic := pics[i];
    if pic is null or pic !~ ('^' || me::text || '/[0-9a-f-]{36}\.(png|jpg|webp|gif)$')
      or not exists (select 1 from storage.objects where bucket_id = 'elsewhere-feed-photos' and name = pic)
      or char_length(btrim(coalesce(alts[i], ''))) not between 1 and 180 then
      raise exception 'Add a short description for each uploaded photo.' using errcode = '22023';
    end if;
    alts[i] := btrim(alts[i]);
  end loop;
  if (select count(distinct x) from unnest(pics) x) <> cardinality(pics) then
    raise exception 'Each photo can only be added once.' using errcode = '22023';
  end if;
  if char_length(feeling) > 40 or char_length(playing) > 120 then
    raise exception 'Keep your mood under 40 characters and now playing under 120.' using errcode = '22023';
  end if;

  if p_repost_of is not null then
    select * into original from public.elsewhere_community_posts p where p.id = p_repost_of and p.kind = 'feed'
      and p.removed_at is null and not elsewhere_internal.blocked(me, p.author) for share;
    if original.id is null then raise exception 'This post is unavailable.' using errcode = '22023'; end if;
    target := original.id;
    -- reposting a plain repost reposts the original
    if original.repost_of is not null and original.body = '' and cardinality(original.photos) = 0 and not original.reblog then
      target := original.repost_of;
      perform 1 from public.elsewhere_community_posts p where p.id = target and p.removed_at is null
        and not elsewhere_internal.blocked(me, p.author) for share;
      if not found then raise exception 'This post is unavailable.' using errcode = '22023'; end if;
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(me::text, 20));
  if target is not null and clean = '' and cardinality(pics) = 0 then
    select id into existing from public.elsewhere_community_posts where author = me and repost_of = target and body = ''
      and cardinality(photos) = 0 and not reblog and kind = 'feed' and removed_at is null limit 1;
    if existing is not null then
      update public.elsewhere_community_posts set removed_at = now() where id = existing;
      return null;
    end if;
    feeling := null; playing := null;
  elsif clean = '' and cardinality(pics) = 0 then
    raise exception 'Write something or add a photo.' using errcode = '22023';
  end if;
  if (select count(*) from public.elsewhere_community_posts where author = me and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'You’ve reached the hourly posting limit. Try again later.' using errcode = '22023';
  end if;
  insert into public.elsewhere_community_posts(author, kind, body, photos, photo_alts, mood, now_playing, repost_of)
    values (me, 'feed', clean, pics, alts, feeling, playing, target)
    returning id into written;
  return written;
end $$;

-- Reblog (keeps the chain, optional note) or share a journal entry to the feed.
create or replace function public.share_elsewhere_post(p_body text default '', p_reblog_of uuid default null, p_journal uuid default null)
returns uuid language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); clean text := btrim(coalesce(p_body, '')); target public.elsewhere_community_posts; owner uuid; written uuid;
begin
  if me is null or not exists (select 1 from public.elsewhere_profiles where id = me) then raise exception 'Set up your profile first.' using errcode = '42501'; end if;
  if char_length(clean) > 2000 then raise exception 'Keep posts under 2,000 characters.' using errcode = '22023'; end if;
  if (p_reblog_of is null) = (p_journal is null) then raise exception 'Choose a post to reblog or a journal entry to share.' using errcode = '22023'; end if;
  if p_reblog_of is not null then
    select * into target from public.elsewhere_community_posts p where p.id = p_reblog_of and p.kind = 'feed' and p.removed_at is null
      and not elsewhere_internal.blocked(me, p.author) for share;
    if target.id is null then raise exception 'This post is unavailable.' using errcode = '22023'; end if;
    -- reblogging a plain repost reblogs the original
    if target.repost_of is not null and target.body = '' and cardinality(target.photos) = 0 and not target.reblog then
      select * into target from public.elsewhere_community_posts where id = target.repost_of and removed_at is null;
      if target.id is null then raise exception 'This post is unavailable.' using errcode = '22023'; end if;
    end if;
  else
    select j.owner into owner from public.elsewhere_journal_entries j where j.id = p_journal and j.published is not null;
    if owner is null or coalesce(elsewhere_internal.profile_access(me, owner), 'none') not in ('owner', 'friend', 'visitor') then
      raise exception 'This journal entry is unavailable.' using errcode = '22023';
    end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text, 20));
  if (select count(*) from public.elsewhere_community_posts where author = me and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'You’ve reached the hourly posting limit. Try again later.' using errcode = '22023';
  end if;
  insert into public.elsewhere_community_posts(author, kind, body, repost_of, reblog, journal_entry)
    values (me, 'feed', clean, target.id, p_reblog_of is not null, p_journal) returning id into written;
  if p_journal is not null and owner <> me then
    perform elsewhere_internal.notify(owner, me, 'reblog', written, 'journal');
  end if;
  return written;
end $$;

create or replace function public.follow_elsewhere_person(p_handle text, p_follow boolean)
returns boolean language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); who uuid;
begin
  if me is null or not exists (select 1 from public.elsewhere_profiles where id = me) then raise exception 'Set up your profile first.' using errcode = '42501'; end if;
  select id into who from public.elsewhere_profiles where handle = lower(btrim(coalesce(p_handle, '')));
  if who is null or who = me or elsewhere_internal.blocked(me, who) then raise exception 'You can’t follow this person.' using errcode = '22023'; end if;
  if p_follow then
    if (select count(*) from public.elsewhere_follows where follower = me and created_at > now() - interval '1 hour') >= 100 then
      raise exception 'You’re following people a little fast. Try again later.' using errcode = '22023';
    end if;
    insert into public.elsewhere_follows(follower, followee) values (me, who) on conflict do nothing;
  else
    delete from public.elsewhere_follows where follower = me and followee = who;
  end if;
  return p_follow;
end $$;

create or replace function public.ask_elsewhere(p_handle text, p_body text, p_anonymous boolean default false)
returns void language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); who uuid; asked uuid;
begin
  if me is null or not exists (select 1 from public.elsewhere_profiles where id = me) then raise exception 'Set up your profile first.' using errcode = '42501'; end if;
  select id into who from public.elsewhere_profiles where handle = lower(btrim(coalesce(p_handle, '')));
  if who is null or who = me or elsewhere_internal.blocked(me, who)
    or coalesce(elsewhere_internal.profile_access(me, who), 'none') not in ('friend', 'visitor') then
    raise exception 'You can’t ask this person.' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_body, ''))) not between 1 and 500 then raise exception 'Ask in up to 500 characters.' using errcode = '22023'; end if;
  if (select count(*) from public.elsewhere_asks where asker = me and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'You’re asking a lot! Try again later.' using errcode = '22023';
  end if;
  insert into public.elsewhere_asks(owner, asker, anonymous, body) values (who, me, coalesce(p_anonymous, false), btrim(p_body)) returning id into asked;
  -- Anonymous asks never reveal the asker in the owner's alerts.
  if coalesce(p_anonymous, false) then
    insert into public.elsewhere_notifications(recipient, actor, kind, detail) values (who, who, 'ask', left(btrim(p_body), 140));
  else
    perform elsewhere_internal.notify(who, me, 'ask', null, left(btrim(p_body), 140));
  end if;
end $$;

create or replace function public.get_elsewhere_asks(p_handle text)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare me uuid := auth.uid(); who uuid; access text;
begin
  select id into who from public.elsewhere_profiles where handle = lower(btrim(coalesce(p_handle, '')));
  if who is null then return jsonb_build_object('missing', true); end if;
  access := coalesce(elsewhere_internal.profile_access(me, who), 'none');
  if access not in ('owner', 'friend', 'visitor') then return jsonb_build_object('missing', true); end if;
  return jsonb_build_object('can_ask', me is not null and access in ('friend', 'visitor'), 'mine', access = 'owner',
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'body', k.body, 'answer', k.answer, 'answered_at', k.answered_at,
        'created_at', k.created_at, 'anonymous', k.anonymous,
        'handle', case when k.anonymous then null else q.handle end, 'display_name', case when k.anonymous then null else q.display_name end,
        'avatar', case when k.anonymous then null else elsewhere_internal.avatar_for(me, q.id) end,
        'can_delete', access = 'owner' or k.asker = me) order by coalesce(k.answered_at, k.created_at) desc), '[]'::jsonb)
      from (select * from public.elsewhere_asks k where k.owner = who
          and (k.answered_at is not null or access = 'owner' or k.asker = me)
          and (me is null or not elsewhere_internal.blocked(me, k.asker))
          order by coalesce(k.answered_at, k.created_at) desc limit 50) k
      join public.elsewhere_profiles q on q.id = k.asker));
end $$;

create or replace function public.answer_elsewhere_ask(p_id uuid, p_answer text, p_share boolean default true)
returns uuid language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); k public.elsewhere_asks; written uuid;
begin
  select * into k from public.elsewhere_asks where id = p_id and owner = me;
  if k.id is null then raise exception 'This question is unavailable.' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_answer, ''))) not between 1 and 2000 then raise exception 'Answer in up to 2,000 characters.' using errcode = '22023'; end if;
  update public.elsewhere_asks set answer = btrim(p_answer), answered_at = now() where id = k.id;
  perform elsewhere_internal.notify(k.asker, me, 'answer', null, left(btrim(p_answer), 140));
  if p_share then
    perform pg_advisory_xact_lock(hashtextextended(me::text, 20));
    insert into public.elsewhere_community_posts(author, kind, body, ask) values (me, 'feed', btrim(p_answer), k.id) returning id into written;
  end if;
  return written;
end $$;

create or replace function public.delete_elsewhere_ask(p_id uuid)
returns void language sql security definer set search_path to '' as $$
  delete from public.elsewhere_asks where id = p_id and (owner = auth.uid() or asker = auth.uid());
$$;

-- Feed: adds the "following" scope (you + friends + people you follow).
create or replace function public.get_elsewhere_social_feed(
  p_scope text default 'everything', p_tag text default null, p_handle text default null, p_post uuid default null,
  p_before timestamptz default null, p_before_id uuid default null
) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare
  me uuid := auth.uid();
  person uuid;
  tag text;
  pattern text;
  items jsonb;
  root jsonb;
begin
  if me is null then raise exception 'Sign in to Elsewhere.' using errcode = '42501'; end if;
  if p_post is not null then
    root := elsewhere_internal.social_post(p_post, me, 0);
    if root is null then return jsonb_build_object('missing', true, 'items', '[]'::jsonb, 'more', false); end if;
    select coalesce(jsonb_agg(elsewhere_internal.social_comment(c.id, me) || jsonb_build_object('replies', (
        select coalesce(jsonb_agg(elsewhere_internal.social_comment(r.id, me) order by r.created_at, r.id), '[]'::jsonb)
        from (select r.id, r.created_at from public.elsewhere_community_posts r where r.parent = p_post and r.reply_to = c.id
          and r.kind = 'reply' and r.removed_at is null and not elsewhere_internal.blocked(me, r.author)
          order by r.created_at, r.id limit 50) r))
      order by c.created_at desc, c.id desc), '[]'::jsonb) into items
    from (select c.id, c.created_at from public.elsewhere_community_posts c where c.parent = p_post and c.kind = 'reply'
        and c.reply_to is null and c.removed_at is null and not elsewhere_internal.blocked(me, c.author)
        and (p_before is null or (c.created_at, c.id) < (p_before, p_before_id))
        order by c.created_at desc, c.id desc limit 21) c;
    return jsonb_build_object('post', root, 'items', items - 20, 'more', jsonb_array_length(items) > 20);
  end if;

  if p_scope is null or p_scope not in ('friends', 'following', 'everything', 'person', 'tag', 'photos') then
    raise exception 'Invalid feed request.' using errcode = '22023';
  end if;
  if p_scope in ('person', 'photos') then
    select id into person from public.elsewhere_profiles where handle = lower(btrim(coalesce(p_handle, '')));
    if person is null or elsewhere_internal.blocked(me, person) then
      return jsonb_build_object('items', '[]'::jsonb, 'more', false);
    end if;
  end if;
  if p_scope = 'tag' then
    tag := lower(ltrim(btrim(coalesce(p_tag, '')), '#'));
    if tag !~ '^[a-z0-9_]{2,40}$' then raise exception 'Choose a tag.' using errcode = '22023'; end if;
    pattern := '(^|[^A-Za-z0-9_])#' || tag || '([^A-Za-z0-9_]|$)';
  end if;
  select coalesce(jsonb_agg(elsewhere_internal.social_post(p.id, me, 0) order by p.created_at desc, p.id desc), '[]'::jsonb)
    into items
  from (
    select p.id, p.created_at from public.elsewhere_community_posts p
    where p.kind = 'feed' and p.removed_at is null and not elsewhere_internal.blocked(me, p.author)
      and (p_before is null or (p.created_at, p.id) < (p_before, p_before_id))
      and case p_scope
        when 'friends' then p.author = me or elsewhere_internal.friends(me, p.author)
        when 'following' then p.author = me or elsewhere_internal.friends(me, p.author)
          or exists (select 1 from public.elsewhere_follows f where f.follower = me and f.followee = p.author)
        when 'person' then p.author = person
        when 'photos' then p.author = person and (cardinality(p.photos) > 0 or p.photo_path is not null)
        when 'tag' then p.body ~* pattern
        else true end
      and (p.repost_of is null or p.body <> '' or cardinality(p.photos) > 0 or exists (
        select 1 from public.elsewhere_community_posts o where o.id = p.repost_of and o.removed_at is null
          and not elsewhere_internal.blocked(me, o.author)))
    order by p.created_at desc, p.id desc limit 21
  ) p;
  return jsonb_build_object('items', items - 20, 'more', jsonb_array_length(items) > 20);
end $$;

-- Profiles: signed-out visitors may see public default-look profiles; adds follows and the ask box.
create or replace function public.get_elsewhere_social_profile(p_handle text)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare
  me uuid := auth.uid();
  person public.elsewhere_profiles;
  page public.elsewhere_profile_pages;
  access text;
  open boolean;
  doc jsonb;
  pair public.elsewhere_friendships;
  state text;
  top jsonb := '[]'::jsonb;
  book jsonb := '[]'::jsonb;
  mode text;
  may_sign boolean := false;
  latest jsonb;
  song_url text;
begin
  select * into person from public.elsewhere_profiles where handle = lower(btrim(coalesce(p_handle, '')));
  if person.id is null then return jsonb_build_object('status', 'missing'); end if;
  access := elsewhere_internal.profile_access(me, person.id);
  if access = 'none' then return jsonb_build_object('status', 'missing'); end if;
  open := access in ('owner', 'friend', 'visitor');
  select * into page from public.elsewhere_profile_pages where owner = person.id;
  doc := case when open then coalesce(page.published, '{}'::jsonb) else '{}'::jsonb end;

  if me is not null then
    select * into pair from public.elsewhere_friendships where user_a = least(me, person.id) and user_b = greatest(me, person.id);
  end if;
  state := case when me is null then 'none' when me = person.id then 'self' when pair.user_a is null then 'none'
    when pair.accepted_at is not null then 'friends' when pair.requested_by = me then 'requested' else 'incoming' end;

  if open then
    select coalesce(jsonb_agg(jsonb_build_object('handle', p.handle, 'display_name', p.display_name,
        'avatar', elsewhere_internal.avatar_for(me, p.id)) order by t.ord), '[]'::jsonb) into top
      from jsonb_array_elements_text(case when jsonb_typeof(doc -> 'topFriends') = 'array' then doc -> 'topFriends' else '[]'::jsonb end)
        with ordinality as t(id, ord)
      join public.elsewhere_profiles p on p.id::text = t.id
      where t.ord <= 8 and elsewhere_internal.friends(person.id, p.id) and (me is null or not elsewhere_internal.blocked(me, p.id));

    mode := coalesce(page.guestbook, 'friends');
    if mode <> 'off' then
      select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'body', g.body, 'created_at', g.created_at,
          'handle', a.handle, 'display_name', a.display_name, 'avatar', elsewhere_internal.avatar_for(me, a.id),
          'can_remove', me is not null and (g.author = me or g.owner = me)) order by g.created_at desc), '[]'::jsonb) into book
        from (select * from public.elsewhere_guestbook where owner = person.id and not hidden order by created_at desc limit 20) g
        join public.elsewhere_profiles a on a.id = g.author
        where me is null or not elsewhere_internal.blocked(me, g.author);
      may_sign := me is not null and (access = 'owner' or mode = 'everyone' or access = 'friend');
    end if;

    if page.published is not null then
      select jsonb_build_object('id', j.id, 'title', j.published ->> 'title', 'excerpt', left(j.published ->> 'body', 240),
          'published_at', j.published_at, 'tags', coalesce(j.published -> 'tags', '[]'::jsonb)) into latest
        from public.elsewhere_journal_entries j where j.owner = person.id and j.published is not null
        order by j.published_at desc, j.id desc limit 1;
    end if;
    song_url := doc #>> '{music,url}';
    if song_url !~ '^https://[^[:space:]"''<>]+$' then song_url := null; end if;
  end if;

  return jsonb_build_object('status', 'ok', 'access', access, 'locked', not open, 'id', case when me is null then null else person.id end,
    'handle', person.handle, 'display_name', person.display_name,
    'avatar', elsewhere_internal.avatar_for(me, person.id),
    'headline', left(doc ->> 'headline', 160), 'mood', left(doc ->> 'mood', 80), 'status_line', left(doc ->> 'status', 80),
    'about', left(doc ->> 'about', 600),
    'music', case when open and (coalesce(doc #>> '{music,title}', '') <> '' or song_url is not null) then jsonb_build_object(
      'title', left(doc #>> '{music,title}', 120), 'artist', left(doc #>> '{music,artist}', 120), 'url', song_url) end,
    'has_page', page.published is not null, 'friendship', state,
    'following', me is not null and exists (select 1 from public.elsewhere_follows f where f.follower = me and f.followee = person.id),
    'counts', jsonb_build_object(
      'friends', (select count(*) from public.elsewhere_friendships f where (f.user_a = person.id or f.user_b = person.id)
        and f.accepted_at is not null),
      'followers', (select count(*) from public.elsewhere_follows f where f.followee = person.id),
      'posts', (select count(*) from public.elsewhere_community_posts p where p.author = person.id and p.kind = 'feed' and p.removed_at is null),
      'photos', (select coalesce(sum(greatest(cardinality(p.photos), case when p.photo_path is null then 0 else 1 end)), 0)
        from public.elsewhere_community_posts p where p.author = person.id and p.kind = 'feed' and p.removed_at is null)),
    'top_friends', top, 'guestbook', book, 'guestbook_mode', coalesce(mode, 'off'), 'can_sign', may_sign, 'journal', latest);
end $$;

revoke all on function elsewhere_internal.board_to_community(), elsewhere_internal.community_role(uuid, uuid),
  elsewhere_internal.community_mod(uuid, uuid), elsewhere_internal.post_community(uuid),
  elsewhere_internal.community_card(public.elsewhere_communities, uuid), elsewhere_internal.score(uuid),
  elsewhere_internal.topic_card(uuid, uuid, boolean), elsewhere_internal.follow_notify() from public, anon, authenticated;
revoke all on function public.list_elsewhere_communities(text, boolean), public.get_elsewhere_community_page(text, text, int),
  public.get_elsewhere_community_thread(uuid, text), public.create_elsewhere_community(text, text, text, text, text, text[], text[]),
  public.update_elsewhere_community(text, text, text, text, text, text[], text[]), public.join_elsewhere_community(text, boolean),
  public.post_elsewhere_community_topic(text, text, text, text, text[], text[]), public.reply_elsewhere_community(uuid, text, uuid),
  public.vote_elsewhere_community(uuid, int), public.pin_elsewhere_community_post(uuid, boolean),
  public.set_elsewhere_community_role(text, text, text), public.ban_elsewhere_community(text, text, boolean),
  public.remove_elsewhere_community_post(uuid), public.share_elsewhere_post(text, uuid, uuid),
  public.follow_elsewhere_person(text, boolean), public.ask_elsewhere(text, text, boolean), public.get_elsewhere_asks(text),
  public.answer_elsewhere_ask(uuid, text, boolean), public.delete_elsewhere_ask(uuid),
  public.get_elsewhere_social_feed(text, text, text, uuid, timestamptz, uuid), public.get_elsewhere_social_profile(text),
  public.can_read_elsewhere_feed_photo(text)
  from public, anon, authenticated;
grant execute on function public.list_elsewhere_communities(text, boolean), public.get_elsewhere_community_page(text, text, int),
  public.get_elsewhere_community_thread(uuid, text), public.create_elsewhere_community(text, text, text, text, text, text[], text[]),
  public.update_elsewhere_community(text, text, text, text, text, text[], text[]), public.join_elsewhere_community(text, boolean),
  public.post_elsewhere_community_topic(text, text, text, text, text[], text[]), public.reply_elsewhere_community(uuid, text, uuid),
  public.vote_elsewhere_community(uuid, int), public.pin_elsewhere_community_post(uuid, boolean),
  public.set_elsewhere_community_role(text, text, text), public.ban_elsewhere_community(text, text, boolean),
  public.remove_elsewhere_community_post(uuid), public.share_elsewhere_post(text, uuid, uuid),
  public.follow_elsewhere_person(text, boolean), public.ask_elsewhere(text, text, boolean), public.get_elsewhere_asks(text),
  public.answer_elsewhere_ask(uuid, text, boolean), public.delete_elsewhere_ask(uuid),
  public.get_elsewhere_social_feed(text, text, text, uuid, timestamptz, uuid), public.get_elsewhere_social_profile(text),
  public.can_read_elsewhere_feed_photo(text)
  to authenticated;
grant execute on function public.get_elsewhere_social_profile(text), public.get_elsewhere_asks(text) to anon;

commit;
