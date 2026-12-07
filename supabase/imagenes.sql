-- LAB HUB · imágenes de los proyectos (banner y logo) en Supabase Storage.
-- Se corre una vez en SQL Editor (también está incluido al final de esquema.sql).
-- ===8<===

-- Columna para el logo (el banner usa "portada")
alter table public.proyectos add column if not exists logo text default '';

-- Espacio "proyectos": las imágenes se ven con su dirección pública; subir/cambiar/borrar solo los miembros
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('proyectos', 'proyectos', true, 5242880,
        array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml'])
on conflict (id) do update set public = true,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "labhub_imagenes_ver" on storage.objects;
create policy "labhub_imagenes_ver" on storage.objects for select to authenticated
  using (bucket_id = 'proyectos' and public.es_miembro());

drop policy if exists "labhub_imagenes_subir" on storage.objects;
create policy "labhub_imagenes_subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'proyectos' and public.es_miembro());

drop policy if exists "labhub_imagenes_cambiar" on storage.objects;
create policy "labhub_imagenes_cambiar" on storage.objects for update to authenticated
  using (bucket_id = 'proyectos' and public.es_miembro())
  with check (bucket_id = 'proyectos' and public.es_miembro());

drop policy if exists "labhub_imagenes_borrar" on storage.objects;
create policy "labhub_imagenes_borrar" on storage.objects for delete to authenticated
  using (bucket_id = 'proyectos' and public.es_miembro());
