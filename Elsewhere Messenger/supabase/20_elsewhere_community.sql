begin;

create table if not exists public.elsewhere_community_posts (
  id uuid primary key default gen_random_uuid(),
  author uuid not null references public.elsewhere_profiles(id) on delete cascade,
  kind text not null check (kind in ('feed', 'topic', 'reply')),
  board text check (board in ('general', 'showcase', 'help')),
  parent uuid references public.elsewhere_community_posts(id) on delete cascade,
  title text,
  body text not null check (char_length(body) <= 8000 and body ~ '[^[:space:]]'),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  check ((kind = 'feed' and board is null and parent is null and title is null) or
         (kind = 'topic' and board is not null and parent is null and title is not null and char_length(title) between 1 and 120) or
         (kind = 'reply' and board is null and parent is not null and title is null))
);
create index if not exists elsewhere_community_kind_idx
  on public.elsewhere_community_posts(kind, created_at desc, id desc) where removed_at is null;
create index if not exists elsewhere_community_parent_idx
  on public.elsewhere_community_posts(parent, created_at desc, id desc) where removed_at is null;
create index if not exists elsewhere_community_author_idx
  on public.elsewhere_community_posts(author, created_at desc);
alter table public.elsewhere_community_posts enable row level security;
revoke all on public.elsewhere_community_posts from public, anon, authenticated;

create or replace function public.get_elsewhere_community(
  p_kind text, p_board text default null, p_topic uuid default null,
  p_before timestamptz default null, p_before_id uuid default null
) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare
  me uuid := auth.uid();
  items jsonb;
  topic jsonb;
begin
  if me is null then raise exception 'Sign in to Elsewhere.' using errcode = '42501'; end if;
  if p_kind is null or p_kind not in ('feed', 'topic', 'reply') or (p_kind = 'reply' and p_topic is null) then
    raise exception 'Invalid community request.' using errcode = '22023';
  end if;
  if p_kind = 'reply' then
    select jsonb_build_object('id', j.id, 'title', j.title, 'body', j.body, 'board', j.board,
           'created_at', j.created_at, 'handle', a.handle, 'display_name', a.display_name, 'mine', j.author = me)
    into topic from public.elsewhere_community_posts j join public.elsewhere_profiles a on a.id = j.author
    where j.id = p_topic and j.kind = 'topic' and j.removed_at is null
      and not elsewhere_internal.blocked(me, j.author);
    if topic is null then return jsonb_build_object('missing', true, 'items', '[]'::jsonb, 'more', false); end if;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', j.id, 'title', j.title, 'body', j.body, 'board', j.board,
    'created_at', j.created_at, 'handle', j.handle, 'display_name', j.display_name, 'mine', j.author = me)
    order by j.created_at desc, j.id desc), '[]'::jsonb) into items
  from (
    select p.*, a.handle, a.display_name from public.elsewhere_community_posts p
    join public.elsewhere_profiles a on a.id = p.author
    where p.kind = p_kind and p.removed_at is null
      and (p_kind <> 'topic' or p_board is null or p.board = p_board)
      and (p_kind <> 'reply' or p.parent = p_topic)
      and (p_before is null or (p.created_at, p.id) < (p_before, p_before_id))
      and not elsewhere_internal.blocked(me, p.author)
    order by p.created_at desc, p.id desc limit 21
  ) j;
  return jsonb_build_object('topic', topic, 'items', items - 20, 'more', jsonb_array_length(items) > 20);
end $$;

create or replace function public.post_elsewhere_community(
  p_kind text, p_body text, p_title text default null, p_board text default null, p_topic uuid default null
) returns uuid language plpgsql security definer set search_path to '' as $$
declare
  me uuid := auth.uid();
  written uuid;
begin
  if me is null or not exists (select 1 from public.elsewhere_profiles where id = me) then
    raise exception 'Set up your Elsewhere profile before posting.' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('feed', 'topic', 'reply') or p_body is null or
     p_body !~ '[^[:space:]]' or char_length(p_body) > (case when p_kind = 'feed' then 2000 else 8000 end) then
    raise exception 'Write a post within the character limit.' using errcode = '22023';
  end if;
  if p_kind = 'topic' and (p_board is null or p_board not in ('general', 'showcase', 'help') or
     p_title is null or p_title !~ '[^[:space:]]' or char_length(btrim(p_title)) > 120) then
    raise exception 'Choose a board and enter a title of up to 120 characters.' using errcode = '22023';
  end if;
  if p_kind = 'reply' then
    perform 1 from public.elsewhere_community_posts p where p.id = p_topic and p.kind = 'topic' and p.removed_at is null
      and not elsewhere_internal.blocked(me, p.author) for share;
    if not found then raise exception 'This thread is unavailable.' using errcode = '22023'; end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text, 20));
  if (select count(*) from public.elsewhere_community_posts where author = me and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'You’ve reached the hourly posting limit. Try again later.' using errcode = '22023';
  end if;
  insert into public.elsewhere_community_posts(author, kind, body, title, board, parent)
    values(me, p_kind, btrim(p_body), case when p_kind = 'topic' then btrim(p_title) end,
      case when p_kind = 'topic' then p_board end, case when p_kind = 'reply' then p_topic end)
    returning id into written;
  return written;
end $$;

create or replace function public.remove_elsewhere_community_post(p_id uuid)
returns void language sql security definer set search_path to '' as $$
  update public.elsewhere_community_posts set removed_at = now()
    where id = p_id and author = auth.uid() and removed_at is null;
$$;

revoke all on function public.get_elsewhere_community(text, text, uuid, timestamptz, uuid),
  public.post_elsewhere_community(text, text, text, text, uuid), public.remove_elsewhere_community_post(uuid)
  from public, anon, authenticated;
grant execute on function public.get_elsewhere_community(text, text, uuid, timestamptz, uuid),
  public.post_elsewhere_community(text, text, text, text, uuid), public.remove_elsewhere_community_post(uuid)
  to authenticated;

commit;

