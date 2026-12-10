-- Elsewhere journals use profile visibility and keep author drafts separate from published entries.
begin;

create table if not exists public.elsewhere_journal_entries (
  id uuid primary key,
  owner uuid not null references public.elsewhere_profiles(id) on delete cascade,
  draft jsonb not null check (jsonb_typeof(draft) = 'object' and pg_column_size(draft) <= 65536),
  published jsonb check (jsonb_typeof(published) = 'object' and pg_column_size(published) <= 65536),
  published_at timestamptz,
  updated_at timestamptz not null default now(),
  check ((published is null) = (published_at is null))
);

create index if not exists elsewhere_journal_owner_updated_idx
  on public.elsewhere_journal_entries(owner, updated_at desc, id desc);
create index if not exists elsewhere_journal_owner_published_idx
  on public.elsewhere_journal_entries(owner, published_at desc, id desc) where published is not null;
alter table public.elsewhere_journal_entries enable row level security;
revoke all on public.elsewhere_journal_entries from public, anon, authenticated;

create or replace function public.get_elsewhere_journal(
  p_handle text default null, p_entry uuid default null, p_before uuid default null
)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare
  me uuid := auth.uid();
  person public.elsewhere_profiles;
  editing boolean := p_handle is null;
  boundary timestamptz;
  entries jsonb;
  access text;
begin
  if editing and me is null then return jsonb_build_object('status', 'sign_in'); end if;
  select * into person from public.elsewhere_profiles
    where case when editing then id = me else handle = lower(btrim(p_handle)) end;
  if person.id is null then
    return jsonb_build_object('status', case when editing then 'profile_required' else 'missing' end);
  end if;
  if not editing then
    access := elsewhere_internal.profile_access(me, person.id);
    if coalesce(access, 'none') not in ('owner', 'friend', 'visitor') or not exists (
      select 1 from public.elsewhere_profile_pages p where p.owner = person.id and p.published is not null
    ) then return jsonb_build_object('status', 'missing'); end if;
  end if;
  if p_before is not null then
    select case when editing then j.updated_at else j.published_at end into boundary
      from public.elsewhere_journal_entries j
      where j.owner = person.id and j.id = p_before and (editing or j.published is not null);
    if not found then return jsonb_build_object('status', 'missing'); end if;
  end if;
  select coalesce(jsonb_agg(
    jsonb_build_object('id', e.id, 'published_at', e.published_at, 'updated_at', e.updated_at) ||
    case when p_entry is null then (e.doc - 'body') || jsonb_build_object('excerpt', left(e.doc ->> 'body', 180))
      else e.doc end order by e.sort_time desc, e.id desc
  ), '[]'::jsonb) into entries from (
    select j.id, j.published_at, case when editing then j.updated_at else j.published_at end as updated_at,
      case when editing then j.updated_at else j.published_at end as sort_time,
      case when editing then j.draft else j.published end as doc
    from public.elsewhere_journal_entries j
    where j.owner = person.id and (editing or j.published is not null)
      and (p_entry is null or j.id = p_entry)
      and (p_before is null or
        (case when editing then j.updated_at else j.published_at end, j.id) < (boundary, p_before))
    order by sort_time desc, j.id desc limit 21
  ) e;
  if p_entry is not null and jsonb_array_length(entries) = 0 then
    return jsonb_build_object('status', 'missing');
  end if;
  return jsonb_build_object('status', 'ok', 'handle', person.handle, 'display_name', person.display_name,
    'profile_published', exists(select 1 from public.elsewhere_profile_pages p where p.owner = person.id and p.published is not null),
    'entries', entries - 20, 'has_more', jsonb_array_length(entries) > 20);
end $$;

create or replace function public.save_elsewhere_journal_entry(
  p_entry uuid, p_title text, p_body text, p_tags text[],
  p_image_url text, p_image_alt text, p_publish boolean default false
)
returns uuid language plpgsql security definer set search_path to '' as $$
declare
  me uuid := auth.uid();
  entry jsonb;
  saved uuid;
  clean_tags text[];
  image_url text := nullif(btrim(p_image_url), '');
begin
  if me is null or not exists (select 1 from public.elsewhere_profiles where id = me) then
    raise exception 'Set up your Elsewhere profile before writing.' using errcode = '42501';
  end if;
  if p_entry is null or p_title is null or char_length(btrim(p_title)) not between 1 and 120 or
      p_body is null or char_length(p_body) > 12000 then
    raise exception 'Enter a title and keep the entry under 12,000 characters.' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_tags), 0) > 8 or exists (
    select 1 from unnest(p_tags) as tags(tag) where tag is null or char_length(btrim(tag)) not between 1 and 24
  ) then raise exception 'Use up to eight tags, 24 characters each.' using errcode = '22023'; end if;
  select coalesce(array_agg(distinct lower(btrim(tag)) order by lower(btrim(tag))), '{}'::text[])
    into clean_tags from unnest(p_tags) as tags(tag);
  if image_url is not null and (
    char_length(image_url) > 2048 or image_url !~* '^https://[a-z0-9][a-z0-9.-]*(:[0-9]+)?([/?#]|$)'
      or image_url ~ '[[:space:]]' or strpos(image_url, chr(92)) > 0
      or char_length(coalesce(btrim(p_image_alt), '')) > 180
  ) then raise exception 'Use an HTTPS image link and short alt text.' using errcode = '22023'; end if;
  if p_publish and (p_body !~ '[^[:space:]]' or not exists(
    select 1 from public.elsewhere_profile_pages p where p.owner = me and p.published is not null
  )) then raise exception 'Publish your profile and write the entry before publishing.' using errcode = '22023'; end if;
  entry := jsonb_build_object('title', btrim(p_title), 'body', p_body, 'tags', clean_tags,
    'image_url', image_url, 'image_alt', case when image_url is null then '' else coalesce(btrim(p_image_alt), '') end);
  insert into public.elsewhere_journal_entries as j (id, owner, draft, published, published_at)
    values (p_entry, me, entry, case when p_publish then entry end, case when p_publish then now() end)
  on conflict (id) do update set draft = excluded.draft, updated_at = now(),
    published = case when p_publish then excluded.draft else j.published end,
    published_at = case when p_publish then coalesce(j.published_at, now()) else j.published_at end
    where j.owner = me
  returning id into saved;
  if saved is null then raise exception 'Entry unavailable.' using errcode = '42501'; end if;
  return saved;
end $$;

create or replace function public.unpublish_elsewhere_journal_entry(p_entry uuid)
returns void language sql security definer set search_path to '' as $$
  update public.elsewhere_journal_entries set published = null, published_at = null, updated_at = now()
    where id = p_entry and owner = auth.uid() and published is not null;
$$;

revoke all on function public.get_elsewhere_journal(text, uuid, uuid) from public, anon, authenticated;
revoke all on function public.save_elsewhere_journal_entry(uuid, text, text, text[], text, text, boolean),
  public.unpublish_elsewhere_journal_entry(uuid) from public, anon, authenticated;
grant execute on function public.get_elsewhere_journal(text, uuid, uuid) to anon, authenticated;
grant execute on function public.save_elsewhere_journal_entry(uuid, text, text, text[], text, text, boolean),
  public.unpublish_elsewhere_journal_entry(uuid) to authenticated;

commit;
