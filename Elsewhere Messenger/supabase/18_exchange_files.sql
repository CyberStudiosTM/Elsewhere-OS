-- Elsewhere Creative Exchange · skin files + moderator. Run once after 15 (additive, safe to run again).
-- .eskin skins are zip files (theme + pictures), so they live in Storage instead of inside the database:
--
-- * Private bucket 'elsewhere-exchange'. Each person uploads only into their own folder: <their user id>/<random id>.eskin
-- * Up to 5 MB per skin, zip files only, and up to 50 skin files per person.
-- * A file can be downloaded by its owner, or by anyone who may see an Exchange listing that uses it
--   (so private and withdrawn skins stay private, and blocked people can't fetch them).
-- * A listing may only use files from its own owner's folder, so nobody can publish someone else's private skin.
-- * People can delete their own files. Nobody can overwrite or list anyone else's.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('elsewhere-exchange', 'elsewhere-exchange', false, 5242880, array['application/zip'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Skin listings point at a file in their owner's folder: package = { format: 'elsewhere-skin-file', file, bytes, sha256 }.
alter table public.elsewhere_resources drop constraint if exists elsewhere_resources_skin_file_owner;
alter table public.elsewhere_resources add constraint elsewhere_resources_skin_file_owner check (
  package->>'file' is null
  or (kind = 'skin' and package->>'file' ~ ('^' || owner::text || '/[0-9a-f-]{36}\.eskin$'))
);

-- True while the signed-in person still has room for another skin file.
create or replace function public.elsewhere_exchange_file_room()
returns boolean language sql stable security definer set search_path to '' as $$
  select auth.uid() is not null and (
    select count(*) from storage.objects
    where bucket_id = 'elsewhere-exchange' and (storage.foldername(name))[1] = auth.uid()::text
  ) < 50;
$$;
revoke all on function public.elsewhere_exchange_file_room() from public, anon;
grant execute on function public.elsewhere_exchange_file_room() to authenticated;

-- True when the person asking may see a listing that uses this file.
create or replace function public.elsewhere_exchange_file_readable(object_name text)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (
    select 1 from public.elsewhere_resources r
    where r.kind = 'skin' and r.package->>'file' = object_name
      and split_part(object_name, '/', 1) = r.owner::text
      and elsewhere_internal.can_see_resource(r, auth.uid())
  );
$$;
revoke all on function public.elsewhere_exchange_file_readable(text) from public;
grant execute on function public.elsewhere_exchange_file_readable(text) to anon, authenticated;

drop policy if exists "Elsewhere exchange files upload" on storage.objects;
create policy "Elsewhere exchange files upload" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'elsewhere-exchange'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and array_length(storage.foldername(name), 1) = 1
    and name ~ '/[0-9a-f-]{36}\.eskin$'
    and public.elsewhere_exchange_file_room()
  );

drop policy if exists "Elsewhere exchange files read" on storage.objects;
create policy "Elsewhere exchange files read" on storage.objects
  for select to anon, authenticated
  using (
    bucket_id = 'elsewhere-exchange'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or public.elsewhere_exchange_file_readable(name))
  );

drop policy if exists "Elsewhere exchange files delete" on storage.objects;
create policy "Elsewhere exchange files delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'elsewhere-exchange' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Cyber moderates the Exchange (reports, restricting and removing listings).
insert into public.elsewhere_exchange_moderators(user_id)
select id from public.elsewhere_profiles where handle = 'cyberthreed'
on conflict do nothing;

-- Shows who moderates now. If this comes back empty, the profile handle wasn't found: check it in Profiles.
select p.handle as moderator from public.elsewhere_exchange_moderators m join public.elsewhere_profiles p on p.id = m.user_id;
