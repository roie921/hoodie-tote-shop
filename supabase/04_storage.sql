-- Install only missing Storage resources. Keep existing files and bucket settings.
do $storage$
declare
  existing_policies text[];
begin
  if not (select relrowsecurity from pg_class where oid='storage.objects'::regclass) then
    raise exception 'RLS is disabled on storage.objects. Check Storage policies before continuing.';
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('custom-designs', 'custom-designs', false, 5242880, array['image/png', 'image/jpeg'])
  on conflict (id) do nothing;
  if not exists (select from storage.buckets where id='custom-designs' and public is false) then
    raise exception 'custom-designs already exists and is not private. Review its public links in Storage before making it private.';
  end if;

  select array(select policyname::text from pg_policies
    where schemaname='storage' and tablename='objects')
    into existing_policies;

  if not ('custom_designs_files_select_own' = any(existing_policies)) then
    create policy "custom_designs_files_select_own" on storage.objects
      for select to authenticated
      using (
        bucket_id = 'custom-designs'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      );
  end if;

  if not ('custom_designs_files_insert_own' = any(existing_policies)) then
    create policy "custom_designs_files_insert_own" on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'custom-designs'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      );
  end if;

  if not ('custom_designs_files_update_own' = any(existing_policies)) then
    create policy "custom_designs_files_update_own" on storage.objects
      for update to authenticated
      using (
        bucket_id = 'custom-designs'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      )
      with check (
        bucket_id = 'custom-designs'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      );
  end if;

  if not ('custom_designs_files_delete_own' = any(existing_policies)) then
    create policy "custom_designs_files_delete_own" on storage.objects
      for delete to authenticated
      using (
        bucket_id = 'custom-designs'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      );
  end if;

  if not ('custom_designs_files_select_admin' = any(existing_policies)) then
    create policy "custom_designs_files_select_admin" on storage.objects
      for select to authenticated
      using (bucket_id = 'custom-designs' and public.is_admin());
  end if;

  if not exists (select from pg_policies where schemaname='storage' and tablename='objects'
    and policyname='custom_designs_files_insert_own' and cmd in ('INSERT','ALL')
    and permissive='PERMISSIVE' and 'authenticated'=any(roles)) then
    raise exception 'Review the existing custom_designs_files_insert_own Storage policy. Expected an authenticated INSERT policy.';
  end if;
end;
$storage$;
