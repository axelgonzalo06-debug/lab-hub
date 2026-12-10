-- ============================================================
--  LAB HUB · entrar solo con la contraseña (sin escribir el correo)
--  Se corre UNA vez en Supabase › SQL Editor › New query.
--
--  Cómo funciona: el hub manda la contraseña a esta función y la base
--  devuelve qué miembros tienen ESA contraseña (comparándola con la clave
--  cifrada de Supabase Auth). Sin la contraseña correcta no devuelve nada,
--  así que los correos no quedan a la vista. Después el hub entra con el
--  login normal de Supabase (correo + contraseña), igual que antes.
--  Es la ÚNICA forma de entrar (no hay campo de correo). Si dos miembros
--  comparten la contraseña, el hub entra como el primero.
-- ============================================================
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
