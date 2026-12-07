-- LAB HUB · datos iniciales (generado por scripts/generar-semilla.mjs)
-- Se corre una vez, después de esquema.sql.

-- 1) Cambiá estos correos por los reales con los que van a entrar.
insert into public.miembros (id, nombre, email) values
  ('axel',  'Axel',  'CORREO-DE-AXEL'),
  ('diego', 'Diego', 'CORREO-DE-DIEGO')
on conflict (id) do update set nombre = excluded.nombre, email = excluded.email;

-- 2) Proyectos
insert into public.proyectos (id, nombre, cliente, resumen, estado, prioridad, responsables, proximo_paso, enlaces, accesos, ficha, notas) values ('burano', 'Burano', 'Burano S.R.L. · constructora', 'Sitio web nuevo que reemplaza al Wix de burano.com.uy, con administrador propio.', 'revision', 'alta', array['diego','axel']::text[], 'Aprobación del sitio y cambio de DNS en Wix para apuntar burano.com.uy a Vercel.', '[{"nombre":"Sitio de prueba","url":"https://burano-web.vercel.app"},{"nombre":"Dominio final","url":"https://www.burano.com.uy"},{"nombre":"Administrador","url":"https://burano-web.vercel.app/admin"},{"nombre":"Repositorio","url":"https://github.com/axelgonzalo06-debug/Burano-prototipo"}]'::jsonb, '[{"servicio":"Administrador del sitio","usuario":"","donde":""},{"servicio":"Vercel · burano-web","usuario":"","donde":""},{"servicio":"Neon · burano-db","usuario":"","donde":""},{"servicio":"Resend","usuario":"","donde":""},{"servicio":"Wix · dominio y DNS","usuario":"","donde":""}]'::jsonb, '{"cobro":"","entrega":"","hosting":"Vercel (cuenta de Diego)","dominio":"burano.com.uy (DNS en Wix)","stack":"Next.js 15.5 · Prisma · Neon · Vercel Blob · Resend","version":"0.5.2"}'::jsonb, 'Textos idénticos al Wix; no se reescriben sin preguntar.') on conflict (id) do nothing;
insert into public.proyectos (id, nombre, cliente, resumen, estado, prioridad, responsables, proximo_paso, enlaces, accesos, ficha, notas) values ('radar', 'Radar de Opinión', 'Uso interno', 'Registra lo que publican líderes de opinión económica en X y blogs, lo clasifica con Claude, avisa y guarda historial.', 'en-curso', 'media', array['diego','axel']::text[], 'Conectar la base de datos en Vercel y pulir la web con los comentarios de Diego.', '[{"nombre":"Aplicación","url":"https://radar-opinion.vercel.app"},{"nombre":"Muestra pública","url":"https://axelgonzalo06-debug.github.io/radar-de-opinion-muestra/"},{"nombre":"Repositorio","url":"https://github.com/axelgonzalo06-debug/radar-de-opinion"}]'::jsonb, '[{"servicio":"Vercel · radar-opinion","usuario":"","donde":""},{"servicio":"Neon · radar-opinion","usuario":"","donde":""},{"servicio":"X API (con costo, apagado)","usuario":"","donde":""},{"servicio":"Twilio / WhatsApp (apagado)","usuario":"","donde":""}]'::jsonb, '{"cobro":"","entrega":"","hosting":"Vercel (cuenta de Diego)","dominio":"radar-opinion.vercel.app","stack":"Node + TypeScript · Postgres · Claude","version":"0.1.0"}'::jsonb, 'Por ahora nada pago: la entrega es la muestra gratuita.') on conflict (id) do nothing;
insert into public.proyectos (id, nombre, cliente, resumen, estado, prioridad, responsables, proximo_paso, enlaces, accesos, ficha, notas) values ('noelia', 'Noelia', 'Noe', '', 'por-definir', 'alta', array['axel']::text[], 'Cargar de qué se trata.', '[]'::jsonb, '[]'::jsonb, '{"cobro":"","entrega":"","hosting":"","dominio":"","stack":"","version":""}'::jsonb, '') on conflict (id) do nothing;
insert into public.proyectos (id, nombre, cliente, resumen, estado, prioridad, responsables, proximo_paso, enlaces, accesos, ficha, notas) values ('marina-goyen', 'Marina Goyen', 'Marina Goyen', '', 'por-definir', 'media', array[]::text[], '', '[]'::jsonb, '[]'::jsonb, '{"cobro":"","entrega":"","hosting":"","dominio":"","stack":"","version":""}'::jsonb, '') on conflict (id) do nothing;
insert into public.proyectos (id, nombre, cliente, resumen, estado, prioridad, responsables, proximo_paso, enlaces, accesos, ficha, notas) values ('supia', 'Supia', '', '', 'por-definir', 'media', array[]::text[], 'Cargar de qué se trata y la web.', '[]'::jsonb, '[]'::jsonb, '{"cobro":"","entrega":"","hosting":"","dominio":"","stack":"","version":""}'::jsonb, '') on conflict (id) do nothing;

-- 3) Tareas de arranque (solo si la tabla está vacía)
insert into public.tareas (texto, proyecto_id, para, prioridad)
select * from (values
  ('Pasarle a Diego los pasos para cambiar el DNS de burano.com.uy', 'burano', 'axel', 'alta'),
  ('Cargar los datos del proyecto de Noelia', 'noelia', 'axel', 'alta'),
  ('Crear la base Neon y conectarla a radar-opinion', 'radar', 'diego', 'media'),
  ('Revisar la muestra del Radar y definir próximos pasos', 'radar', 'ambos', 'media')
) as v(texto, proyecto_id, para, prioridad)
where not exists (select 1 from public.tareas);
