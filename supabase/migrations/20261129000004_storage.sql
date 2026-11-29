-- ════════════════════════════════════════════════════════════════════
-- Lumify PIM — 0004 · Storage (DAM)
-- Bucket privado "assets". Ruta obligatoria: {organization_id}/...
-- ════════════════════════════════════════════════════════════════════

insert into storage.buckets (id, name, public, file_size_limit)
values ('assets', 'assets', false, 524288000)   -- 500 MB por archivo
on conflict (id) do nothing;

create policy "assets_select" on storage.objects for select to authenticated
  using (bucket_id = 'assets'
         and (select private.can_access_org(((storage.foldername(name))[1])::uuid)));

create policy "assets_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'assets'
              and (select private.can_write(((storage.foldername(name))[1])::uuid, 'dam')));

create policy "assets_update" on storage.objects for update to authenticated
  using (bucket_id = 'assets'
         and (select private.can_write(((storage.foldername(name))[1])::uuid, 'dam')));

create policy "assets_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'assets'
         and (select private.can_write(((storage.foldername(name))[1])::uuid, 'dam')));
