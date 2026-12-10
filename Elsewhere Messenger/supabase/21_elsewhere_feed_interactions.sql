begin;

alter table public.elsewhere_community_posts add column if not exists photo_path text;
alter table public.elsewhere_community_posts add column if not exists photo_alt text;

create table if not exists public.elsewhere_feed_reactions (
  post uuid not null references public.elsewhere_community_posts(id) on delete cascade,
  author uuid not null references public.elsewhere_profiles(id) on delete cascade,
  reaction text not null check (reaction in ('like', 'love', 'sparkle')),
  primary key (post, author)
);
alter table public.elsewhere_feed_reactions enable row level security;
revoke all on public.elsewhere_feed_reactions from public, anon, authenticated;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('elsewhere-feed-photos','elsewhere-feed-photos',false,3145728,array['image/png','image/jpeg','image/webp','image/gif'])
on conflict(id) do update set public=false, file_size_limit=excluded.file_size_limit, allowed_mime_types=excluded.allowed_mime_types;

create or replace function public.can_read_elsewhere_feed_photo(p_path text)
returns boolean language sql stable security definer set search_path to '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.elsewhere_community_posts p where p.photo_path=p_path
      and p.kind='feed' and p.removed_at is null and not elsewhere_internal.blocked(auth.uid(),p.author)
  );
$$;
revoke all on function public.can_read_elsewhere_feed_photo(text) from public, anon, authenticated;
grant execute on function public.can_read_elsewhere_feed_photo(text) to authenticated;

drop policy if exists "Elsewhere feed photo upload" on storage.objects;
create policy "Elsewhere feed photo upload" on storage.objects for insert to authenticated with check (
  bucket_id='elsewhere-feed-photos' and (storage.foldername(name))[1]=(select auth.uid())::text
  and array_length(storage.foldername(name),1)=1
);
drop policy if exists "Elsewhere feed photo read" on storage.objects;
create policy "Elsewhere feed photo read" on storage.objects for select to authenticated using (
  bucket_id='elsewhere-feed-photos' and public.can_read_elsewhere_feed_photo(name)
);
drop policy if exists "Elsewhere feed photo remove" on storage.objects;
create policy "Elsewhere feed photo remove" on storage.objects for delete to authenticated using (
  bucket_id='elsewhere-feed-photos' and (storage.foldername(name))[1]=(select auth.uid())::text
);

create or replace function elsewhere_internal.elsewhere_feed_details(p_post uuid, p_viewer uuid)
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'id', p.id, 'body', p.body, 'created_at', p.created_at, 'mine', p.author=p_viewer,
    'handle', a.handle, 'display_name', a.display_name, 'photo_path', p.photo_path, 'photo_alt', p.photo_alt,
    'comments', (select count(*) from public.elsewhere_community_posts c where c.parent=p.id and c.kind='reply'
      and c.removed_at is null and not elsewhere_internal.blocked(p_viewer,c.author)),
    'reactions', (select coalesce(jsonb_object_agg(q.reaction,q.total),'{}') from (
      select r.reaction,count(*) as total from public.elsewhere_feed_reactions r where r.post=p.id
      and not elsewhere_internal.blocked(p_viewer,r.author) group by r.reaction
    ) q),
    'my_reaction', (select reaction from public.elsewhere_feed_reactions where post=p.id and author=p_viewer)
  ) from public.elsewhere_community_posts p join public.elsewhere_profiles a on a.id=p.author
  where p.id=p_post and p.kind='feed' and p.removed_at is null and not elsewhere_internal.blocked(p_viewer,p.author);
$$;
revoke all on function elsewhere_internal.elsewhere_feed_details(uuid,uuid) from public, anon, authenticated;

create or replace function public.get_elsewhere_feed(
  p_post uuid default null,p_before timestamptz default null,p_before_id uuid default null
) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare me uuid := auth.uid(); items jsonb; root jsonb;
begin
  if me is null then raise exception 'Sign in to Elsewhere.' using errcode='42501'; end if;
  if p_post is null then
    select coalesce(jsonb_agg(elsewhere_internal.elsewhere_feed_details(p.id,me)
      order by p.created_at desc,p.id desc),'[]') into items from (
        select id,created_at from public.elsewhere_community_posts
        where kind='feed' and removed_at is null and not elsewhere_internal.blocked(me,author)
          and (p_before is null or (created_at,id)<(p_before,p_before_id))
        order by created_at desc,id desc limit 21
      ) p;
  else
    root := elsewhere_internal.elsewhere_feed_details(p_post,me);
    if root is null then return jsonb_build_object('missing',true,'items','[]'::jsonb,'more',false); end if;
    select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'body',c.body,'created_at',c.created_at,
      'handle',c.handle,'display_name',c.display_name,'mine',c.author=me) order by c.created_at desc,c.id desc),'[]')
      into items from (
        select p.*,a.handle,a.display_name from public.elsewhere_community_posts p
        join public.elsewhere_profiles a on a.id=p.author
        where p.parent=p_post and p.kind='reply' and p.removed_at is null and not elsewhere_internal.blocked(me,p.author)
          and (p_before is null or (p.created_at,p.id)<(p_before,p_before_id))
        order by p.created_at desc,p.id desc limit 21
      ) c;
  end if;
  return jsonb_build_object('post',root,'items',items-20,'more',jsonb_array_length(items)>20);
end $$;

create or replace function public.publish_elsewhere_feed_post(p_body text,p_photo text default null,p_alt text default null)
returns uuid language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); written uuid;
begin
  if p_photo is not null and (me is null or p_photo !~ ('^'||me::text||'/[0-9a-f-]{36}\.(png|jpg|webp|gif)$')
    or not exists (select 1 from storage.objects where bucket_id='elsewhere-feed-photos' and name=p_photo)
    or char_length(btrim(coalesce(p_alt,''))) not between 1 and 180) then
    raise exception 'Add a short description for your uploaded photo.' using errcode='22023';
  end if;
  written := public.post_elsewhere_community('feed',p_body);
  if p_photo is not null then update public.elsewhere_community_posts set photo_path=p_photo,photo_alt=btrim(p_alt) where id=written; end if;
  return written;
end $$;

create or replace function public.comment_elsewhere_feed(p_post uuid,p_body text)
returns uuid language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); written uuid;
begin
  if me is null or not exists(select 1 from public.elsewhere_profiles where id=me) then
    raise exception 'Set up your profile first.' using errcode='42501';
  end if;
  if p_body is null or p_body !~ '[^[:space:]]' or char_length(p_body)>2000 then
    raise exception 'Write a comment of up to 2,000 characters.' using errcode='22023';
  end if;
  perform 1 from public.elsewhere_community_posts p where p.id=p_post and p.kind='feed' and p.removed_at is null
    and not elsewhere_internal.blocked(me,p.author) for share;
  if not found then raise exception 'This post is unavailable.' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text,20));
  if (select count(*) from public.elsewhere_community_posts where author=me and created_at>now()-interval '1 hour')>=30 then
    raise exception 'You’ve reached the hourly posting limit. Try again later.' using errcode='22023';
  end if;
  insert into public.elsewhere_community_posts(author,kind,body,parent) values(me,'reply',btrim(p_body),p_post)
  returning id into written;
  return written;
end $$;

create or replace function public.react_elsewhere_feed(p_post uuid,p_reaction text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid();
begin
  if me is null or not exists(select 1 from public.elsewhere_profiles where id=me) then
    raise exception 'Set up your profile first.' using errcode='42501';
  end if;
  perform 1 from public.elsewhere_community_posts p where p.id=p_post and p.kind='feed' and p.removed_at is null
    and not elsewhere_internal.blocked(me,p.author) for share;
  if not found then raise exception 'This post is unavailable.' using errcode='22023'; end if;
  if p_reaction is null then
    delete from public.elsewhere_feed_reactions where post=p_post and author=me;
  elsif p_reaction in ('like','love','sparkle') then
    insert into public.elsewhere_feed_reactions values(p_post,me,p_reaction)
    on conflict(post,author) do update set reaction=excluded.reaction;
  else raise exception 'Choose a supported reaction.' using errcode='22023';
  end if;
  return elsewhere_internal.elsewhere_feed_details(p_post,me);
end $$;

revoke all on function public.get_elsewhere_feed(uuid,timestamptz,uuid),
  public.publish_elsewhere_feed_post(text,text,text),public.comment_elsewhere_feed(uuid,text),
  public.react_elsewhere_feed(uuid,text) from public,anon,authenticated;
grant execute on function public.get_elsewhere_feed(uuid,timestamptz,uuid),
  public.publish_elsewhere_feed_post(text,text,text),public.comment_elsewhere_feed(uuid,text),
  public.react_elsewhere_feed(uuid,text) to authenticated;
commit;
