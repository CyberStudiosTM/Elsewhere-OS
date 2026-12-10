-- Elsewhere Social, phase 1 | run once in the Supabase SQL Editor (safe to run again).
-- Adds richer feed posts (up to 4 photos, mood, now playing, reposts + quotes, threaded replies),
-- notifications, avatars on posts, post reports, and moderator removal. Needs 11, 15, 19, 20 and 21 first.
begin;

-- ── Richer posts ──────────────────────────────────────────────────────────────────────────────
alter table public.elsewhere_community_posts add column if not exists photos text[] not null default '{}';
alter table public.elsewhere_community_posts add column if not exists photo_alts text[] not null default '{}';
alter table public.elsewhere_community_posts add column if not exists mood text;
alter table public.elsewhere_community_posts add column if not exists now_playing text;
alter table public.elsewhere_community_posts add column if not exists repost_of uuid
  references public.elsewhere_community_posts(id) on delete cascade;
alter table public.elsewhere_community_posts add column if not exists reply_to uuid
  references public.elsewhere_community_posts(id) on delete set null;

alter table public.elsewhere_community_posts drop constraint if exists elsewhere_social_extras_ok;
alter table public.elsewhere_community_posts add constraint elsewhere_social_extras_ok check (
  cardinality(photos) <= 4 and cardinality(photo_alts) = cardinality(photos)
  and (mood is null or char_length(mood) between 1 and 40)
  and (now_playing is null or char_length(now_playing) between 1 and 120)
  and (repost_of is null or kind = 'feed')
  and (reply_to is null or kind = 'reply'));
-- A feed post may have an empty body only when it is a plain repost or a photo post.
alter table public.elsewhere_community_posts drop constraint if exists elsewhere_community_posts_body_check;
alter table public.elsewhere_community_posts drop constraint if exists elsewhere_social_body_ok;
alter table public.elsewhere_community_posts add constraint elsewhere_social_body_ok check (
  char_length(body) <= 8000 and (body ~ '[^[:space:]]'
    or (kind = 'feed' and body = '' and (repost_of is not null or cardinality(photos) > 0))));
create index if not exists elsewhere_community_repost_idx
  on public.elsewhere_community_posts(repost_of) where repost_of is not null;
create index if not exists elsewhere_community_reply_to_idx
  on public.elsewhere_community_posts(reply_to) where reply_to is not null;

create or replace function public.can_read_elsewhere_feed_photo(p_path text)
returns boolean language sql stable security definer set search_path to '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.elsewhere_community_posts p where (p.photo_path = p_path or p_path = any(p.photos))
      and p.kind = 'feed' and p.removed_at is null and not elsewhere_internal.blocked(auth.uid(), p.author)
  );
$$;
revoke all on function public.can_read_elsewhere_feed_photo(text) from public, anon, authenticated;
grant execute on function public.can_read_elsewhere_feed_photo(text) to authenticated;

-- ── Notifications ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.elsewhere_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient uuid not null references public.elsewhere_profiles(id) on delete cascade,
  actor uuid not null references public.elsewhere_profiles(id) on delete cascade,
  kind text not null check (kind in ('reaction', 'comment', 'reply', 'mention', 'repost', 'wall',
    'friend_request', 'friend_accept', 'forum_reply')),
  post uuid references public.elsewhere_community_posts(id) on delete cascade,
  detail text check (detail is null or char_length(detail) <= 160),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists elsewhere_notifications_recipient_idx
  on public.elsewhere_notifications(recipient, created_at desc, id desc);
create index if not exists elsewhere_notifications_unread_idx
  on public.elsewhere_notifications(recipient) where read_at is null;
alter table public.elsewhere_notifications enable row level security;
revoke all on public.elsewhere_notifications from public, anon, authenticated;

create or replace function elsewhere_internal.notify(p_recipient uuid, p_actor uuid, p_kind text,
  p_post uuid default null, p_detail text default null)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if p_recipient is null or p_actor is null or p_recipient = p_actor
    or elsewhere_internal.blocked(p_recipient, p_actor) then return; end if;
  -- One unread alert per person per post for reactions, and per person for friend requests.
  if p_kind in ('reaction', 'friend_request') then
    update public.elsewhere_notifications set detail = left(p_detail, 160), created_at = now()
      where recipient = p_recipient and actor = p_actor and kind = p_kind
        and post is not distinct from p_post and read_at is null;
    if found then return; end if;
  end if;
  insert into public.elsewhere_notifications(recipient, actor, kind, post, detail)
    values (p_recipient, p_actor, p_kind, p_post, left(p_detail, 160));
end $$;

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
      if target.kind = 'feed' then
        if new.reply_to is not null then
          select author into root_author from public.elsewhere_community_posts where id = new.reply_to;
          perform elsewhere_internal.notify(root_author, new.author, 'reply', target.id, left(new.body, 140));
          skip := skip || root_author;
        end if;
        if not (target.author = any(skip)) then
          perform elsewhere_internal.notify(target.author, new.author, 'comment', target.id, left(new.body, 140));
        end if;
      elsif target.kind = 'topic' then
        perform elsewhere_internal.notify(target.author, new.author, 'forum_reply', target.id, left(new.body, 140));
      end if;
      skip := skip || target.author;
    elsif new.kind = 'feed' and new.repost_of is not null then
      select * into target from public.elsewhere_community_posts where id = new.repost_of;
      perform elsewhere_internal.notify(target.author, new.author, 'repost', target.id, nullif(left(new.body, 140), ''));
      skip := skip || target.author;
    end if;
    for mention in
      select distinct rtrim(m[1], '.') from regexp_matches(lower(new.body), '(?:^|[^a-z0-9_.@])@([a-z0-9_.]{3,30})', 'g') as m limit 10
    loop
      who := null;
      select id into who from public.elsewhere_profiles where handle = mention;
      if who is not null and not (who = any(skip)) then
        perform elsewhere_internal.notify(who, new.author, 'mention', link, left(new.body, 140));
      end if;
    end loop;
  exception when others then
    null; -- a notification problem must never stop someone from posting
  end;
  return null;
end $$;
drop trigger if exists elsewhere_social_post_notify on public.elsewhere_community_posts;
create trigger elsewhere_social_post_notify after insert on public.elsewhere_community_posts
  for each row execute function elsewhere_internal.social_post_notify();

create or replace function elsewhere_internal.social_reaction_notify()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  begin
    perform elsewhere_internal.notify(p.author, new.author, 'reaction', p.id, new.reaction)
      from public.elsewhere_community_posts p where p.id = new.post and p.kind = 'feed';
  exception when others then null;
  end;
  return null;
end $$;
drop trigger if exists elsewhere_social_reaction_notify on public.elsewhere_feed_reactions;
create trigger elsewhere_social_reaction_notify after insert or update of reaction on public.elsewhere_feed_reactions
  for each row execute function elsewhere_internal.social_reaction_notify();

create or replace function elsewhere_internal.social_wall_notify()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  begin
    perform elsewhere_internal.notify(new.owner, new.author, 'wall', null, left(new.body, 140));
  exception when others then null;
  end;
  return null;
end $$;
drop trigger if exists elsewhere_social_wall_notify on public.elsewhere_guestbook;
create trigger elsewhere_social_wall_notify after insert on public.elsewhere_guestbook
  for each row execute function elsewhere_internal.social_wall_notify();

create or replace function elsewhere_internal.social_friend_notify()
returns trigger language plpgsql security definer set search_path to '' as $$
declare other uuid := case when new.requested_by = new.user_a then new.user_b else new.user_a end;
begin
  begin
    if new.accepted_at is not null and (tg_op = 'INSERT' or old.accepted_at is null) then
      perform elsewhere_internal.notify(new.requested_by, other, 'friend_accept');
    elsif new.accepted_at is null and (tg_op = 'INSERT' or old.requested_by is distinct from new.requested_by) then
      perform elsewhere_internal.notify(other, new.requested_by, 'friend_request');
    end if;
  exception when others then null;
  end;
  return null;
end $$;
drop trigger if exists elsewhere_social_friend_notify on public.elsewhere_friendships;
create trigger elsewhere_social_friend_notify after insert or update on public.elsewhere_friendships
  for each row execute function elsewhere_internal.social_friend_notify();

-- ── Shared pieces ─────────────────────────────────────────────────────────────────────────────
-- A person's profile picture, only when this viewer may see their profile. Web links only.
create or replace function elsewhere_internal.avatar_for(p_viewer uuid, p_person uuid)
returns text language plpgsql stable security definer set search_path to '' as $$
declare doc jsonb; src text;
begin
  if coalesce(elsewhere_internal.profile_access(p_viewer, p_person), 'none') not in ('owner', 'friend', 'visitor') then return null; end if;
  select published into doc from public.elsewhere_profile_pages where owner = p_person;
  src := doc ->> 'avatar';
  if src like 'asset:%' and jsonb_typeof(doc -> 'assets') = 'array' then
    select a ->> 'src' into src from jsonb_array_elements(doc -> 'assets') a where a ->> 'id' = substr(src, 7) limit 1;
  end if;
  if src is null or char_length(src) > 2048 or src !~ '^(https://[^[:space:]"''<>\\]+|/[^/\\[:space:]"''<>][^[:space:]"''<>\\]*)$' then
    return null;
  end if;
  return src;
end $$;

create or replace function elsewhere_internal.social_comment(p_id uuid, p_viewer uuid)
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id', c.id, 'body', c.body, 'created_at', c.created_at, 'mine', c.author = p_viewer,
    'handle', a.handle, 'display_name', a.display_name, 'avatar', elsewhere_internal.avatar_for(p_viewer, c.author),
    'reply_to', c.reply_to,
    'can_remove', c.author = p_viewer or root.author = p_viewer or elsewhere_internal.moderator(p_viewer))
  from public.elsewhere_community_posts c
  join public.elsewhere_profiles a on a.id = c.author
  join public.elsewhere_community_posts root on root.id = c.parent
  where c.id = p_id and c.kind = 'reply' and c.removed_at is null and not elsewhere_internal.blocked(p_viewer, c.author);
$$;

create or replace function elsewhere_internal.social_post(p_id uuid, p_viewer uuid, p_depth int default 0)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  return (select jsonb_build_object(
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
      and r.body = '' and cardinality(r.photos) = 0 and r.removed_at is null),
    'plain_repost', p.repost_of is not null and p.body = '' and cardinality(p.photos) = 0,
    'repost', case when p.repost_of is not null and p_depth = 0 then elsewhere_internal.social_post(p.repost_of, p_viewer, 1) end,
    'latest', case when p_depth = 0 then (select coalesce(jsonb_agg(x.item order by x.created_at, x.id), '[]'::jsonb) from (
      select c.id, c.created_at, elsewhere_internal.social_comment(c.id, p_viewer) as item
        from public.elsewhere_community_posts c where c.parent = p.id and c.kind = 'reply' and c.removed_at is null
          and not elsewhere_internal.blocked(p_viewer, c.author)
        order by c.created_at desc, c.id desc limit 2) x) else '[]'::jsonb end,
    'can_remove', p.author = p_viewer or elsewhere_internal.moderator(p_viewer))
  from public.elsewhere_community_posts p join public.elsewhere_profiles a on a.id = p.author
  where p.id = p_id and p.kind = 'feed' and p.removed_at is null and not elsewhere_internal.blocked(p_viewer, p.author));
end $$;

create or replace function elsewhere_internal.trending(p_viewer uuid)
returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('tag', t.tag, 'posts', t.total) order by t.total desc, t.tag), '[]'::jsonb)
  from (
    select lower(m[1]) as tag, count(distinct p.id) as total
    from public.elsewhere_community_posts p
    cross join lateral regexp_matches(p.body, '(?:^|[^A-Za-z0-9_])#([A-Za-z0-9_]{2,40})', 'g') as m
    where p.kind = 'feed' and p.removed_at is null and p.created_at > now() - interval '7 days'
      and not elsewhere_internal.blocked(p_viewer, p.author)
    group by 1 order by 2 desc, 1 limit 6
  ) t;
$$;

revoke all on function elsewhere_internal.notify(uuid, uuid, text, uuid, text), elsewhere_internal.social_post_notify(),
  elsewhere_internal.social_reaction_notify(), elsewhere_internal.social_wall_notify(), elsewhere_internal.social_friend_notify(),
  elsewhere_internal.avatar_for(uuid, uuid), elsewhere_internal.social_comment(uuid, uuid),
  elsewhere_internal.social_post(uuid, uuid, int), elsewhere_internal.trending(uuid) from public, anon, authenticated;

-- ── Reading ───────────────────────────────────────────────────────────────────────────────────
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
    -- Top-level comments newest first, each with its replies oldest first.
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

  if p_scope is null or p_scope not in ('friends', 'everything', 'person', 'tag', 'photos') then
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
        when 'person' then p.author = person
        when 'photos' then p.author = person and (cardinality(p.photos) > 0 or p.photo_path is not null)
        when 'tag' then p.body ~* pattern
        else true end
      -- hide plain reposts whose original is gone or hidden
      and (p.repost_of is null or p.body <> '' or cardinality(p.photos) > 0 or exists (
        select 1 from public.elsewhere_community_posts o where o.id = p.repost_of and o.removed_at is null
          and not elsewhere_internal.blocked(me, o.author)))
    order by p.created_at desc, p.id desc limit 21
  ) p;
  return jsonb_build_object('items', items - 20, 'more', jsonb_array_length(items) > 20);
end $$;

create or replace function public.get_elsewhere_trending()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in to Elsewhere.' using errcode = '42501'; end if;
  return elsewhere_internal.trending(auth.uid());
end $$;

-- Everything the social shell needs at start: me, unread alerts, friends (with away messages) and trends.
create or replace function public.get_elsewhere_social_me()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare me uuid := auth.uid(); person public.elsewhere_profiles; pals jsonb; mod boolean;
begin
  if me is null then return jsonb_build_object('status', 'sign_in'); end if;
  select * into person from public.elsewhere_profiles where id = me;
  if person.id is null then return jsonb_build_object('status', 'profile_required'); end if;
  mod := elsewhere_internal.moderator(me);
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'handle', p.handle, 'display_name', p.display_name,
      'avatar', elsewhere_internal.avatar_for(me, p.id),
      'away', (select jsonb_build_object('body', w.body, 'style', w.style, 'away_since', w.away_since)
        from public.elsewhere_away_messages w where w.user_id = p.id and w.is_active))
      order by lower(p.display_name), p.handle), '[]'::jsonb) into pals
  from public.elsewhere_friendships f
  join public.elsewhere_profiles p on p.id = case when f.user_a = me then f.user_b else f.user_a end
  where (f.user_a = me or f.user_b = me) and f.accepted_at is not null and not elsewhere_internal.blocked(me, p.id);
  return jsonb_build_object('status', 'ok', 'id', me, 'handle', person.handle, 'display_name', person.display_name,
    'avatar', elsewhere_internal.avatar_for(me, me), 'moderator', mod,
    'has_page', exists (select 1 from public.elsewhere_profile_pages where owner = me and published is not null),
    'unread', (select count(*) from public.elsewhere_notifications n where n.recipient = me and n.read_at is null
      and not elsewhere_internal.blocked(me, n.actor)),
    'requests', (select count(*) from public.elsewhere_friendships f where (f.user_a = me or f.user_b = me)
      and f.accepted_at is null and f.requested_by <> me and not elsewhere_internal.blocked(me, f.requested_by)),
    'open_reports', case when mod then (select count(distinct r.post) from public.elsewhere_post_reports r
      join public.elsewhere_community_posts p on p.id = r.post where r.resolved_at is null and p.removed_at is null) else 0 end,
    'friends', pals, 'trending', elsewhere_internal.trending(me));
end $$;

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
  if me is null then raise exception 'Sign in to Elsewhere.' using errcode = '42501'; end if;
  select * into person from public.elsewhere_profiles where handle = lower(btrim(coalesce(p_handle, '')));
  if person.id is null then return jsonb_build_object('status', 'missing'); end if;
  access := elsewhere_internal.profile_access(me, person.id);
  if access = 'none' then return jsonb_build_object('status', 'missing'); end if;
  open := access in ('owner', 'friend', 'visitor');
  select * into page from public.elsewhere_profile_pages where owner = person.id;
  doc := case when open then coalesce(page.published, '{}'::jsonb) else '{}'::jsonb end;

  select * into pair from public.elsewhere_friendships where user_a = least(me, person.id) and user_b = greatest(me, person.id);
  state := case when me = person.id then 'self' when pair.user_a is null then 'none'
    when pair.accepted_at is not null then 'friends' when pair.requested_by = me then 'requested' else 'incoming' end;

  if open then
    select coalesce(jsonb_agg(jsonb_build_object('handle', p.handle, 'display_name', p.display_name,
        'avatar', elsewhere_internal.avatar_for(me, p.id)) order by t.ord), '[]'::jsonb) into top
      from jsonb_array_elements_text(case when jsonb_typeof(doc -> 'topFriends') = 'array' then doc -> 'topFriends' else '[]'::jsonb end)
        with ordinality as t(id, ord)
      join public.elsewhere_profiles p on p.id::text = t.id
      where t.ord <= 8 and elsewhere_internal.friends(person.id, p.id) and not elsewhere_internal.blocked(me, p.id);

    mode := coalesce(page.guestbook, 'friends');
    if mode <> 'off' then
      select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'body', g.body, 'created_at', g.created_at,
          'handle', a.handle, 'display_name', a.display_name, 'avatar', elsewhere_internal.avatar_for(me, a.id),
          'can_remove', g.author = me or g.owner = me) order by g.created_at desc), '[]'::jsonb) into book
        from (select * from public.elsewhere_guestbook where owner = person.id and not hidden order by created_at desc limit 20) g
        join public.elsewhere_profiles a on a.id = g.author
        where not elsewhere_internal.blocked(me, g.author);
      may_sign := access = 'owner' or mode = 'everyone' or access = 'friend';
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

  return jsonb_build_object('status', 'ok', 'access', access, 'locked', not open, 'id', person.id,
    'handle', person.handle, 'display_name', person.display_name,
    'avatar', elsewhere_internal.avatar_for(me, person.id),
    'headline', left(doc ->> 'headline', 160), 'mood', left(doc ->> 'mood', 80), 'status_line', left(doc ->> 'status', 80),
    'about', left(doc ->> 'about', 600),
    'music', case when open and (coalesce(doc #>> '{music,title}', '') <> '' or song_url is not null) then jsonb_build_object(
      'title', left(doc #>> '{music,title}', 120), 'artist', left(doc #>> '{music,artist}', 120), 'url', song_url) end,
    'has_page', page.published is not null, 'friendship', state,
    'counts', jsonb_build_object(
      'friends', (select count(*) from public.elsewhere_friendships f where (f.user_a = person.id or f.user_b = person.id)
        and f.accepted_at is not null),
      'posts', (select count(*) from public.elsewhere_community_posts p where p.author = person.id and p.kind = 'feed' and p.removed_at is null),
      'photos', (select coalesce(sum(greatest(cardinality(p.photos), case when p.photo_path is null then 0 else 1 end)), 0)
        from public.elsewhere_community_posts p where p.author = person.id and p.kind = 'feed' and p.removed_at is null)),
    'top_friends', top, 'guestbook', book, 'guestbook_mode', coalesce(mode, 'off'), 'can_sign', may_sign, 'journal', latest);
end $$;

create or replace function public.get_elsewhere_notifications(p_before timestamptz default null, p_before_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare me uuid := auth.uid(); items jsonb;
begin
  if me is null then raise exception 'Sign in to Elsewhere.' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'kind', n.kind, 'post', n.post, 'post_kind', p.kind,
      'detail', n.detail, 'created_at', n.created_at, 'read', n.read_at is not null,
      'handle', a.handle, 'display_name', a.display_name, 'avatar', elsewhere_internal.avatar_for(me, a.id),
      'snippet', case when p.removed_at is null then left(coalesce(nullif(p.title, ''), p.body), 90) end)
    order by n.created_at desc, n.id desc), '[]'::jsonb) into items
  from (select * from public.elsewhere_notifications n where n.recipient = me
      and not elsewhere_internal.blocked(me, n.actor)
      and (p_before is null or (n.created_at, n.id) < (p_before, p_before_id))
      order by n.created_at desc, n.id desc limit 31) n
  join public.elsewhere_profiles a on a.id = n.actor
  left join public.elsewhere_community_posts p on p.id = n.post;
  return jsonb_build_object('items', items - 30, 'more', jsonb_array_length(items) > 30,
    'unread', (select count(*) from public.elsewhere_notifications n where n.recipient = me and n.read_at is null
      and not elsewhere_internal.blocked(me, n.actor)));
end $$;

-- ── Writing ───────────────────────────────────────────────────────────────────────────────────
create or replace function public.mark_elsewhere_notifications_read()
returns void language plpgsql security definer set search_path to '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in to Elsewhere.' using errcode = '42501'; end if;
  update public.elsewhere_notifications set read_at = now() where recipient = auth.uid() and read_at is null;
  -- keep alerts for about six months
  delete from public.elsewhere_notifications where recipient = auth.uid() and created_at < now() - interval '180 days';
end $$;

-- New post, photo post, quote post, or (empty body, no photos) a plain repost that toggles on and off.
-- Returns the new post id, or null when a plain repost was undone.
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
    if original.repost_of is not null and original.body = '' and cardinality(original.photos) = 0 then
      target := original.repost_of;
      perform 1 from public.elsewhere_community_posts p where p.id = target and p.removed_at is null
        and not elsewhere_internal.blocked(me, p.author) for share;
      if not found then raise exception 'This post is unavailable.' using errcode = '22023'; end if;
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(me::text, 20));
  if target is not null and clean = '' and cardinality(pics) = 0 then
    select id into existing from public.elsewhere_community_posts where author = me and repost_of = target and body = ''
      and cardinality(photos) = 0 and kind = 'feed' and removed_at is null limit 1;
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

create or replace function public.comment_elsewhere_social(p_post uuid, p_body text, p_reply_to uuid default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  me uuid := auth.uid();
  root uuid;
  target_author uuid;
  root_author uuid;
  post_author uuid;
  written uuid;
begin
  if me is null or not exists (select 1 from public.elsewhere_profiles where id = me) then
    raise exception 'Set up your profile first.' using errcode = '42501';
  end if;
  if p_body is null or p_body !~ '[^[:space:]]' or char_length(p_body) > 2000 then
    raise exception 'Write a comment of up to 2,000 characters.' using errcode = '22023';
  end if;
  select author into post_author from public.elsewhere_community_posts p where p.id = p_post and p.kind = 'feed'
    and p.removed_at is null and not elsewhere_internal.blocked(me, p.author) for share;
  if post_author is null then raise exception 'This post is unavailable.' using errcode = '22023'; end if;
  if p_reply_to is not null then
    select coalesce(c.reply_to, c.id), c.author into root, target_author from public.elsewhere_community_posts c
      where c.id = p_reply_to and c.parent = p_post and c.kind = 'reply' and c.removed_at is null
        and not elsewhere_internal.blocked(me, c.author);
    if root is null then raise exception 'This comment is unavailable.' using errcode = '22023'; end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text, 20));
  if (select count(*) from public.elsewhere_community_posts where author = me and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'You’ve reached the hourly posting limit. Try again later.' using errcode = '22023';
  end if;
  insert into public.elsewhere_community_posts(author, kind, body, parent, reply_to)
    values (me, 'reply', btrim(p_body), p_post, root) returning id into written;
  -- replies are grouped under the first comment; also tell the person actually being answered
  if p_reply_to is not null and root <> p_reply_to then
    select author into root_author from public.elsewhere_community_posts where id = root;
    if target_author <> root_author and target_author <> post_author then
      perform elsewhere_internal.notify(target_author, me, 'reply', p_post, left(btrim(p_body), 140));
    end if;
  end if;
  return elsewhere_internal.social_comment(written, me);
end $$;

create or replace function public.react_elsewhere_social(p_post uuid, p_reaction text)
returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  perform public.react_elsewhere_feed(p_post, p_reaction);
  return elsewhere_internal.social_post(p_post, auth.uid(), 0);
end $$;

-- Authors, moderators, and (for comments) the owner of the post can remove.
create or replace function public.remove_elsewhere_community_post(p_id uuid)
returns void language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in to Elsewhere.' using errcode = '42501'; end if;
  update public.elsewhere_community_posts p set removed_at = now()
    where p.id = p_id and p.removed_at is null and (p.author = me or elsewhere_internal.moderator(me)
      or (p.kind = 'reply' and exists (select 1 from public.elsewhere_community_posts r
        where r.id = p.parent and r.kind = 'feed' and r.author = me)));
  if elsewhere_internal.moderator(me) then
    update public.elsewhere_post_reports set resolved_at = now() where post = p_id and resolved_at is null;
  end if;
end $$;

-- ── Reports ───────────────────────────────────────────────────────────────────────────────────
create table if not exists public.elsewhere_post_reports (
  id uuid primary key default gen_random_uuid(),
  post uuid not null references public.elsewhere_community_posts(id) on delete cascade,
  reporter uuid not null references public.elsewhere_profiles(id) on delete cascade,
  reason text not null check (char_length(reason) between 1 and 500),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  unique (post, reporter)
);
create index if not exists elsewhere_post_reports_open_idx on public.elsewhere_post_reports(created_at) where resolved_at is null;
alter table public.elsewhere_post_reports enable row level security;
revoke all on public.elsewhere_post_reports from public, anon, authenticated;

create or replace function public.report_elsewhere_post(p_post uuid, p_reason text)
returns void language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); why text := btrim(coalesce(p_reason, ''));
begin
  if me is null or not exists (select 1 from public.elsewhere_profiles where id = me) then
    raise exception 'Set up your profile first.' using errcode = '42501';
  end if;
  if char_length(why) not between 1 and 500 then raise exception 'Tell us what’s wrong in up to 500 characters.' using errcode = '22023'; end if;
  perform 1 from public.elsewhere_community_posts p where p.id = p_post and p.removed_at is null and p.author <> me
    and not elsewhere_internal.blocked(me, p.author);
  if not found then raise exception 'This post is unavailable.' using errcode = '22023'; end if;
  if (select count(*) from public.elsewhere_post_reports where reporter = me and created_at > now() - interval '1 day') >= 20 then
    raise exception 'You’ve sent a lot of reports today. Try again tomorrow.' using errcode = '22023';
  end if;
  insert into public.elsewhere_post_reports(post, reporter, reason) values (p_post, me, why)
    on conflict (post, reporter) do update set reason = excluded.reason, created_at = now(), resolved_at = null;
end $$;

create or replace function public.get_elsewhere_post_reports()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare me uuid := auth.uid();
begin
  if not elsewhere_internal.moderator(me) then raise exception 'Moderators only.' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(x.item order by x.latest desc), '[]'::jsonb) from (
    select max(r.created_at) as latest, jsonb_build_object('post', p.id, 'kind', p.kind, 'parent', p.parent,
      'title', p.title, 'body', left(p.body, 400), 'created_at', p.created_at, 'handle', a.handle, 'display_name', a.display_name,
      'reports', count(*), 'reasons', (array_agg(r.reason order by r.created_at desc))[1:5]) as item
    from public.elsewhere_post_reports r
    join public.elsewhere_community_posts p on p.id = r.post
    join public.elsewhere_profiles a on a.id = p.author
    where r.resolved_at is null and p.removed_at is null
    group by p.id, a.id) x);
end $$;

create or replace function public.dismiss_elsewhere_post_reports(p_post uuid)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if not elsewhere_internal.moderator(auth.uid()) then raise exception 'Moderators only.' using errcode = '42501'; end if;
  update public.elsewhere_post_reports set resolved_at = now() where post = p_post and resolved_at is null;
end $$;

-- Older web clients: keep empty-body posts (reposts, photo-only) out of the old feed list.
create or replace function public.get_elsewhere_feed(
  p_post uuid default null, p_before timestamptz default null, p_before_id uuid default null
) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare me uuid := auth.uid(); items jsonb; root jsonb;
begin
  if me is null then raise exception 'Sign in to Elsewhere.' using errcode = '42501'; end if;
  if p_post is null then
    select coalesce(jsonb_agg(elsewhere_internal.elsewhere_feed_details(p.id, me)
      order by p.created_at desc, p.id desc), '[]') into items from (
        select id, created_at from public.elsewhere_community_posts
        where kind = 'feed' and removed_at is null and body <> '' and not elsewhere_internal.blocked(me, author)
          and (p_before is null or (created_at, id) < (p_before, p_before_id))
        order by created_at desc, id desc limit 21
      ) p;
  else
    root := elsewhere_internal.elsewhere_feed_details(p_post, me);
    if root is null then return jsonb_build_object('missing', true, 'items', '[]'::jsonb, 'more', false); end if;
    select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'body', c.body, 'created_at', c.created_at,
      'handle', c.handle, 'display_name', c.display_name, 'mine', c.author = me) order by c.created_at desc, c.id desc), '[]')
      into items from (
        select p.*, a.handle, a.display_name from public.elsewhere_community_posts p
        join public.elsewhere_profiles a on a.id = p.author
        where p.parent = p_post and p.kind = 'reply' and p.removed_at is null and not elsewhere_internal.blocked(me, p.author)
          and (p_before is null or (p.created_at, p.id) < (p_before, p_before_id))
        order by p.created_at desc, p.id desc limit 21
      ) c;
  end if;
  return jsonb_build_object('post', root, 'items', items - 20, 'more', jsonb_array_length(items) > 20);
end $$;

revoke all on function public.get_elsewhere_social_feed(text, text, text, uuid, timestamptz, uuid), public.get_elsewhere_trending(),
  public.get_elsewhere_social_me(), public.get_elsewhere_social_profile(text),
  public.get_elsewhere_notifications(timestamptz, uuid), public.mark_elsewhere_notifications_read(),
  public.publish_elsewhere_social_post(text, text[], text[], text, text, uuid), public.comment_elsewhere_social(uuid, text, uuid),
  public.react_elsewhere_social(uuid, text), public.remove_elsewhere_community_post(uuid), public.report_elsewhere_post(uuid, text),
  public.get_elsewhere_post_reports(), public.dismiss_elsewhere_post_reports(uuid), public.get_elsewhere_feed(uuid, timestamptz, uuid)
  from public, anon, authenticated;
grant execute on function public.get_elsewhere_social_feed(text, text, text, uuid, timestamptz, uuid), public.get_elsewhere_trending(),
  public.get_elsewhere_social_me(), public.get_elsewhere_social_profile(text),
  public.get_elsewhere_notifications(timestamptz, uuid), public.mark_elsewhere_notifications_read(),
  public.publish_elsewhere_social_post(text, text[], text[], text, text, uuid), public.comment_elsewhere_social(uuid, text, uuid),
  public.react_elsewhere_social(uuid, text), public.remove_elsewhere_community_post(uuid), public.report_elsewhere_post(uuid, text),
  public.get_elsewhere_post_reports(), public.dismiss_elsewhere_post_reports(uuid), public.get_elsewhere_feed(uuid, timestamptz, uuid)
  to authenticated;

commit;
