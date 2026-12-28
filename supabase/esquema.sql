-- ============================================================
--  LAB HUB · esquema de la base (Supabase / Postgres)
--  Se corre UNA vez en Supabase › SQL Editor › New query.
--  Solo los correos cargados en "miembros" pueden leer o escribir.
-- ============================================================

-- Quiénes usan el hub. El correo tiene que ser el mismo con el que entran.
create table if not exists public.miembros (
  id      text primary key,            -- 'axel', 'diego'
  nombre  text not null,
  email   text not null unique
);

create table if not exists public.proyectos (
  id            text primary key,      -- 'burano', 'radar'…
  nombre        text not null,
  cliente       text default '',
  resumen       text default '',
  estado        text not null default 'por-definir',
  prioridad     text not null default 'media' check (prioridad in ('alta','media','baja')),
  responsables  text[] not null default '{}',
  proximo_paso  text default '',
  enlaces       jsonb not null default '[]',   -- [{nombre, url}]
  accesos       jsonb not null default '[]',   -- [{servicio, usuario, donde}]  ¡sin contraseñas!
  ficha         jsonb not null default '{}',   -- {cobro, entrega, hosting, dominio, stack, version}
  notas         text default '',
  web           text default '',           -- botón "Visitar web"
  admin         text default '',           -- botón "Ver admin"
  portada       text default '',           -- URL de la imagen de la tarjeta
  progreso      int check (progreso between 0 and 100),  -- vacío = según el estado
  actualizado   timestamptz not null default now(),
  creado        timestamptz not null default now()
);

create table if not exists public.tareas (
  id           uuid primary key default gen_random_uuid(),
  texto        text not null,
  proyecto_id  text references public.proyectos(id) on delete set null,
  para         text not null default 'ambos',   -- id de miembro o 'ambos'
  prioridad    text not null default 'media' check (prioridad in ('alta','media','baja')),
  hecha        boolean not null default false,
  hecha_en     timestamptz,
  hecha_por    text,
  creado_por   text,
  creado       timestamptz not null default now()
);

create table if not exists public.comentarios (
  id           uuid primary key default gen_random_uuid(),
  proyecto_id  text not null references public.proyectos(id) on delete cascade,
  autor        text not null,                   -- id de miembro
  texto        text not null,
  creado       timestamptz not null default now()
);

-- Para bases creadas con la versión anterior
alter table public.proyectos add column if not exists web text default '';
alter table public.proyectos add column if not exists admin text default '';
alter table public.proyectos add column if not exists portada text default '';
alter table public.proyectos add column if not exists progreso int check (progreso between 0 and 100);
alter table public.proyectos add column if not exists logo text default '';

-- "actualizado" se mueve solo en cada cambio de un proyecto
create or replace function public.tocar_actualizado() returns trigger
language plpgsql as $$ begin new.actualizado = now(); return new; end $$;
drop trigger if exists proyectos_actualizado on public.proyectos;
create trigger proyectos_actualizado before update on public.proyectos
  for each row execute function public.tocar_actualizado();

-- ¿El usuario que pide es miembro?
create or replace function public.es_miembro() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.miembros where lower(email) = lower(auth.jwt() ->> 'email'))
$$;

-- Permisos: todo cerrado salvo para miembros con sesión iniciada
alter table public.miembros    enable row level security;
alter table public.proyectos   enable row level security;
alter table public.tareas      enable row level security;
alter table public.comentarios enable row level security;

drop policy if exists miembros_leen on public.miembros;
create policy miembros_leen on public.miembros for select to authenticated using (public.es_miembro());

drop policy if exists miembros_todo on public.proyectos;
create policy miembros_todo on public.proyectos for all to authenticated
  using (public.es_miembro()) with check (public.es_miembro());

drop policy if exists miembros_todo on public.tareas;
create policy miembros_todo on public.tareas for all to authenticated
  using (public.es_miembro()) with check (public.es_miembro());

drop policy if exists miembros_todo on public.comentarios;
create policy miembros_todo on public.comentarios for all to authenticated
  using (public.es_miembro()) with check (public.es_miembro());

-- Acceso por la API (Data API). Desde 2026 Supabase ya no lo da solo a las tablas nuevas.
-- Solo para usuarios con sesión iniciada; los permisos de arriba filtran a los miembros.
grant usage on schema public to authenticated;
grant select on public.miembros to authenticated;
grant select, insert, update, delete on public.proyectos, public.tareas, public.comentarios to authenticated;
grant execute on function public.es_miembro() to authenticated;

-- El conector de Claude (supabase/functions/labhub-mcp) entra con service_role: también necesita acceso.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.miembros, public.proyectos, public.tareas, public.comentarios to service_role;

-- Tiempo real: avisar cambios de estas tablas
do $$
declare t text;
begin
  foreach t in array array['proyectos','tareas','comentarios'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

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

-- Entrar solo con la contraseña: ver supabase/entrada-solo-clave.sql (mismo contenido)
create extension if not exists pgcrypto with schema extensions;
create or replace function public.entrada_por_clave(clave text)
returns table (id text, nombre text, email text)
language sql stable security definer set search_path = '' as $$
  select m.id, m.nombre, m.email
  from public.miembros m
  join auth.users u on lower(u.email) = lower(m.email)
  where length(coalesce(clave, '')) >= 6
    and u.encrypted_password is not null
    and u.encrypted_password = extensions.crypt(clave, u.encrypted_password)
  order by m.nombre
$$;
revoke all on function public.entrada_por_clave(text) from public;
grant execute on function public.entrada_por_clave(text) to anon, authenticated;
