-- Elsewhere Profiles · picture storage.
-- Profile pictures used to live inside the profile document itself, which is capped at ~700 KB, so a page
-- built on photos couldn't fit. Pictures now upload here and the profile keeps only their links.
--
-- * Public bucket: anyone can view a picture by its link (profiles are meant to be seen).
-- * Each person uploads only into their own folder: <their user id>/<random id>.<ext>
-- * Up to 3 MB per picture, images only, and up to 300 pictures per person.
-- * People can delete their own pictures. Nobody can overwrite or list anyone else's.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('elsewhere-profile-media', 'elsewhere-profile-media', true, 3145728, array['image/png', 'image/jpeg', 'image/gif', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- True while the signed-in person still has room for another profile picture.
create or replace function public.elsewhere_profile_media_room()
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select auth.uid() is not null and (
    select count(*) from storage.objects
    where bucket_id = 'elsewhere-profile-media' and (storage.foldername(name))[1] = auth.uid()::text
  ) < 300;
$$;
revoke all on function public.elsewhere_profile_media_room() from public, anon;
grant execute on function public.elsewhere_profile_media_room() to authenticated;

drop policy if exists "Elsewhere profile pictures upload" on storage.objects;
create policy "Elsewhere profile pictures upload" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'elsewhere-profile-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and array_length(storage.foldername(name), 1) = 1
    and public.elsewhere_profile_media_room()
  );

-- Only needed so people can see and delete their own uploads (public links work without it).
drop policy if exists "Elsewhere profile pictures own" on storage.objects;
create policy "Elsewhere profile pictures own" on storage.objects
  for select to authenticated
  using (bucket_id = 'elsewhere-profile-media' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Elsewhere profile pictures delete" on storage.objects;
create policy "Elsewhere profile pictures delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'elsewhere-profile-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
