-- LAB HUB · código de los sitios (.zip) en Supabase Storage.
-- Se corre una vez en SQL Editor (también está incluido en esquema.sql). Se puede repetir sin problema.
-- ===8<===

-- Espacio "codigos": el .zip de cada sitio. PRIVADO: solo los miembros con sesión iniciada
-- pueden ver, subir o borrar, y la descarga va con un enlace que vence al minuto.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('codigos', 'codigos', false, 52428800, array['application/zip'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "labhub_codigos_ver" on storage.objects;
create policy "labhub_codigos_ver" on storage.objects for select to authenticated
  using (bucket_id = 'codigos' and public.es_miembro());

drop policy if exists "labhub_codigos_subir" on storage.objects;
create policy "labhub_codigos_subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'codigos' and public.es_miembro());

drop policy if exists "labhub_codigos_borrar" on storage.objects;
create policy "labhub_codigos_borrar" on storage.objects for delete to authenticated
  using (bucket_id = 'codigos' and public.es_miembro());
